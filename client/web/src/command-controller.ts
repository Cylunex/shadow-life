import {
  commandId,
  executionResultSchema,
  writeCapabilityNameSchema,
  type ExecutionResult,
  type WriteCapabilityName,
} from "@shadow/contracts";

export type Execute = (
  capability: WriteCapabilityName,
  input: unknown,
  scope: string,
  durableCommandId?: string,
) => Promise<ExecutionResult>;

// The recovered receipt still describes the original command. Never present it as a
// confirmation of edits made while that command had an unknown outcome.
type BrowserReceipt = ExecutionResult & { recoveredEarlierInput?: true };

type PendingWrite = {
  capability: WriteCapabilityName;
  serialized: string;
  durableCommandId: string | undefined;
  operation: Promise<BrowserReceipt>;
};

type CommandState = "pending" | "unknown";
type StoredCommand = {
  version: 2;
  issuer: string;
  subjectId: string;
  clientId: string;
  capability: WriteCapabilityName;
  inputDigest: string;
  commandId: string;
  intentId: string;
  state: CommandState;
  createdAt: string;
  updatedAt: string;
};
type StoredDraft = {
  version: 1;
  issuer: string;
  subjectId: string;
  clientId: string;
  commandId: string;
  inputDigest: string;
  expiresAt: string;
  input: unknown;
};
type LegacyCommand = {
  version: 1;
  capability: WriteCapabilityName;
  inputHash: string;
  commandId: string;
  state: string;
};

export interface CommandStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

const DRAFT_TTL_MS = 30 * 60 * 1000;
const invalidJournalMessage = "浏览器重试状态异常。请先核对上一笔操作，当前内容尚未提交。";

export class CommandController {
  private readonly inFlight = new Map<string, PendingWrite>();
  private identity: { issuer: string; subjectId: string; clientId: string } | undefined;

  constructor(
    private readonly fetcher: typeof fetch,
    private readonly headers: () => HeadersInit,
    private readonly journalStorage: CommandStorage,
    private readonly namespace = "shadow-life:web-command:v2",
    private readonly draftStorage: CommandStorage = journalStorage,
  ) {}

  setIdentity(issuer: string, subjectId: string, clientId: string): void {
    const next = { issuer: issuer.trim(), subjectId: subjectId.trim(), clientId: clientId.trim() };
    if (!next.issuer || !next.subjectId || !next.clientId)
      throw new Error("服务端没有返回完整的会话身份，已停止写入。");
    if (
      this.identity &&
      (this.identity.issuer !== next.issuer ||
        this.identity.subjectId !== next.subjectId ||
        this.identity.clientId !== next.clientId) &&
      this.inFlight.size
    )
      throw new Error("写入过程中会话身份发生变化，请等待当前操作结束。");
    this.identity = next;
  }

  readonly execute = async (
    capability: WriteCapabilityName,
    input: unknown,
    scope: string,
    durableCommandId?: string,
  ): Promise<BrowserReceipt> => {
    const identity = this.identity;
    if (!identity) throw new Error("会话身份仍在初始化，请稍后重试；本次没有提交。");
    const key = this.key(scope, identity);
    const serialized = stableJson(input);
    const running = this.inFlight.get(key);
    if (running) {
      if (
        running.capability !== capability ||
        running.serialized !== serialized ||
        running.durableCommandId !== durableCommandId
      ) {
        throw new Error("上一笔操作仍在保存，当前内容尚未提交。");
      }
      return running.operation;
    }
    const run = () => this.executeOne(capability, serialized, scope, key, identity, durableCommandId);
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    const operation = locks ? Promise.resolve(locks.request(`shadow-life:${key}`, run)) : run();
    this.inFlight.set(key, { capability, serialized, durableCommandId, operation });
    try {
      return await operation;
    } finally {
      this.inFlight.delete(key);
    }
  };

  private async executeOne(
    capability: WriteCapabilityName,
    serialized: string,
    scope: string,
    key: string,
    identity: { issuer: string; subjectId: string; clientId: string },
    durableCommandId?: string,
  ): Promise<BrowserReceipt> {
    const inputDigest = await digest(serialized);
    const previous = await this.read(key, identity, scope);
    if (previous) {
      const recovered = await this.recover(previous, key);
      if (
        previous.capability !== capability ||
        (durableCommandId && previous.commandId !== durableCommandId)
      ) {
        throw new Error(
          recovered
            ? "已确认上一笔操作保存成功，当前操作尚未提交。"
            : "上一笔操作的结果仍未知，当前操作尚未提交。请先恢复原操作。",
        );
      }
      let receipt = recovered;
      if (!receipt) {
        // Legacy entries did not persist the session identity. They can recover
        // an existing receipt, but cannot authorize resubmission in this session.
        if (previous.intentId.startsWith("intent_legacy_")) {
          throw new Error("未找到旧版操作的回执。请先核对原操作，当前内容尚未提交。");
        }
        // A new tab may have the journal but no session draft. Reuse the original
        // command ID only with an exact copy of the submitted snapshot.
        if (previous.inputDigest === inputDigest) {
          receipt = await this.submit(previous, JSON.parse(serialized), key);
        } else {
          const draft = await this.readDraft(key, previous);
          if (!draft) {
            throw new Error(
              "未找到上一笔操作的回执或有效草稿。请核对原操作，使用原内容重试。当前改动尚未提交。",
            );
          }
          receipt = await this.submit(previous, draft.input, key);
        }
      }
      return previous.inputDigest === inputDigest ? receipt : { ...receipt, recoveredEarlierInput: true };
    }

    // Submit the same snapshot that was compared before waiting for the browser lock.
    const input: unknown = JSON.parse(serialized);
    const now = new Date().toISOString();
    const command: StoredCommand = {
      version: 2,
      ...identity,
      capability,
      inputDigest,
      commandId: durableCommandId ?? `cmd_web_${crypto.randomUUID()}`,
      intentId: `intent_web_${crypto.randomUUID()}`,
      state: "pending",
      createdAt: now,
      updatedAt: now,
    };
    this.write(key, command);
    this.writeDraft(key, {
      version: 1,
      ...identity,
      commandId: command.commandId,
      inputDigest,
      expiresAt: new Date(Date.now() + DRAFT_TTL_MS).toISOString(),
      input,
    });
    return this.submit(command, input, key);
  }

  private request(...args: Parameters<typeof fetch>): ReturnType<typeof fetch> {
    const fetcher = this.fetcher;
    return fetcher(...args);
  }

  private async recover(command: StoredCommand, key: string): Promise<ExecutionResult | undefined> {
    let response: Response;
    try {
      response = await this.request(`/api/operations/by-command/${encodeURIComponent(command.commandId)}`, {
        headers: this.headers(),
      });
    } catch {
      this.markUnknown(key, command);
      throw new Error("网络不可用，上一笔操作的结果仍未知；请恢复网络后重试。");
    }
    if (response.ok) {
      const result = this.parseReceipt(await response.json(), command);
      return this.finish(key, result);
    }
    if (response.status === 404) {
      this.markUnknown(key, command);
      return undefined;
    }
    this.markUnknown(key, command);
    throw new Error(await responseMessage(response, "暂时无法确认上一笔操作是否成功。"));
  }

  private async submit(command: StoredCommand, input: unknown, key: string): Promise<ExecutionResult> {
    let response: Response;
    try {
      response = await this.request(`/api/commands/${command.capability}`, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          protocol: "shadow.command",
          capability: command.capability,
          command_id: command.commandId,
          input,
        }),
      });
    } catch {
      this.markUnknown(key, command);
      throw new Error("提交后连接中断，结果尚未确认；再次点击会先查询并重放原操作，不会创建新操作。");
    }
    if (!response.ok) {
      const value = (await response
        .clone()
        .json()
        .catch(() => undefined)) as { code?: string; message?: string } | undefined;
      if ([400, 409, 413, 422].includes(response.status) && value?.code !== "outcome_unknown")
        this.clear(key);
      else this.markUnknown(key, command);
      throw new Error(value?.message ?? `保存失败（HTTP ${response.status}）`);
    }
    const result = this.parseReceipt(await response.json(), command);
    return this.finish(key, result);
  }

  private parseReceipt(value: unknown, command: StoredCommand): ExecutionResult {
    const parsed = executionResultSchema.safeParse(value);
    if (
      !parsed.success ||
      parsed.data.status !== "committed" ||
      parsed.data.command_id !== command.commandId ||
      parsed.data.capability !== command.capability
    )
      throw new Error("服务端返回的执行回执与当前操作不匹配；结果保持未知，请勿重复提交。");
    return parsed.data;
  }

  private finish(key: string, result: ExecutionResult): ExecutionResult {
    try {
      this.clear(key);
      return result;
    } catch {
      return {
        ...result,
        warnings: [
          ...result.warnings,
          "服务端已保存，但浏览器未能清理本地恢复状态；后续会继续按同一命令核对。",
        ],
      };
    }
  }

  private markUnknown(key: string, command: StoredCommand): void {
    this.write(key, { ...command, state: "unknown", updatedAt: new Date().toISOString() });
  }

  private async read(
    key: string,
    identity: { issuer: string; subjectId: string; clientId: string },
    scope: string,
  ): Promise<StoredCommand | undefined> {
    let raw: string | null;
    try {
      raw = this.journalStorage.getItem(key);
    } catch {
      throw new Error("浏览器无法读取安全重试状态；为避免重复写入，本次没有提交。");
    }
    if (!raw) {
      const legacyKey = `${this.namespace}:${scope}`;
      let legacyRaw: string | null;
      try {
        legacyRaw = this.journalStorage.getItem(legacyKey);
      } catch {
        throw new Error("浏览器无法读取安全重试状态；为避免重复写入，本次没有提交。");
      }
      if (!legacyRaw) return undefined;
      let legacy: LegacyCommand | null;
      try {
        legacy = JSON.parse(legacyRaw);
      } catch {
        legacy = null;
      }
      if (
        legacy?.version !== 1 ||
        !commandId.safeParse(legacy.commandId).success ||
        !writeCapabilityNameSchema.safeParse(legacy.capability).success ||
        typeof legacy.inputHash !== "string"
      )
        throw new Error(invalidJournalMessage);
      const now = new Date().toISOString();
      const migrated: StoredCommand = {
        version: 2,
        ...identity,
        capability: legacy.capability,
        inputDigest: await digest(legacy.inputHash),
        commandId: legacy.commandId,
        intentId: `intent_legacy_${legacy.commandId}`,
        state: "unknown",
        createdAt: now,
        updatedAt: now,
      };
      this.write(key, migrated);
      this.remove(this.journalStorage, legacyKey);
      return migrated;
    }
    let value: StoredCommand | null;
    try {
      value = JSON.parse(raw);
    } catch {
      value = null;
    }
    if (
      value?.version !== 2 ||
      value.issuer !== identity.issuer ||
      value.subjectId !== identity.subjectId ||
      value.clientId !== identity.clientId ||
      !commandId.safeParse(value.commandId).success ||
      !writeCapabilityNameSchema.safeParse(value.capability).success ||
      typeof value.intentId !== "string" ||
      !value.intentId ||
      typeof value.inputDigest !== "string" ||
      !/^[0-9a-f]{64}$/u.test(value.inputDigest)
    ) {
      throw new Error(invalidJournalMessage);
    }
    return value;
  }

  private async readDraft(key: string, command: StoredCommand): Promise<StoredDraft | undefined> {
    const draftKey = `${key}:draft`;
    let raw: string | null;
    try {
      raw = this.draftStorage.getItem(draftKey);
    } catch {
      return undefined;
    }
    if (!raw) return undefined;
    let draft: StoredDraft | null;
    try {
      draft = JSON.parse(raw);
    } catch {
      draft = null;
    }
    if (
      draft?.version === 1 &&
      draft.issuer === command.issuer &&
      draft.subjectId === command.subjectId &&
      draft.clientId === command.clientId &&
      draft.commandId === command.commandId &&
      draft.inputDigest === command.inputDigest &&
      Date.parse(draft.expiresAt) > Date.now() &&
      draft.input !== undefined &&
      (await digest(stableJson(draft.input))) === command.inputDigest
    ) {
      return draft;
    }
    this.remove(this.draftStorage, draftKey);
    return undefined;
  }

  private write(key: string, value: StoredCommand): void {
    try {
      this.journalStorage.setItem(key, JSON.stringify(value));
    } catch {
      throw new Error("浏览器无法保存安全重试状态；为避免重复写入，本次没有提交。");
    }
  }
  private writeDraft(key: string, value: StoredDraft): void {
    try {
      this.draftStorage.setItem(`${key}:draft`, JSON.stringify(value));
    } catch {
      this.remove(this.journalStorage, key);
      throw new Error("浏览器无法保存本次临时草稿；为避免无法安全重放，本次没有提交。");
    }
  }
  private clear(key: string): void {
    this.remove(this.draftStorage, `${key}:draft`);
    this.remove(this.journalStorage, key);
  }
  private remove(storage: CommandStorage, key: string): void {
    if (storage.removeItem) storage.removeItem(key);
    else storage.setItem(key, "");
  }
  private key(scope: string, identity: { issuer: string; subjectId: string; clientId: string }): string {
    return `${this.namespace}:${encodeURIComponent(identity.issuer)}:${encodeURIComponent(identity.subjectId)}:${encodeURIComponent(identity.clientId)}:${scope}`;
  }
}

function stableJson(value: unknown): string {
  // Preserve JSON wire semantics (omitted optional fields and null array entries).
  return JSON.stringify(value, (_key, entry: unknown) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return entry;
    return Object.fromEntries(
      Object.entries(entry).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
    );
  });
}

async function digest(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value),
    hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function responseMessage(response: Response, fallback: string): Promise<string> {
  const value = (await response.json().catch(() => undefined)) as { message?: string } | undefined;
  return value?.message ?? fallback;
}
