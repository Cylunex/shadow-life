// Wallet merchant labels and bank descriptors can identify different parties.
// Only a labelled payment method can establish the card, never product text.
export function walletCard(texts: readonly string[]): string | undefined {
  const methods = new Set<string>();
  for (const text of texts) {
    const lines = text
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter(Boolean);
    for (const [i, line] of lines.entries()) {
      const label = /^(?:付款方式|支付方式|扣款方式)(?:[:：]\s*(.*))?$/u.exec(line);
      if (!label) continue;
      const method = (label[1] || lines[i + 1] || "").normalize("NFKC").replace(/\s+/gu, "");
      if (!method || method === "信用卡") continue;
      methods.add(method);
    }
  }
  if (methods.size !== 1) return undefined;
  const card = /^(?:招商银行|招行)信用卡(?:\((?:尾号)?(\d{4})\)|尾号(\d{4}))$/u.exec([...methods][0]!);
  return card?.[1] ?? card?.[2];
}

export function isBankMail(
  source:
    | { kind: string; external_id?: string | null | undefined; original_text?: string | null | undefined }
    | undefined,
): boolean {
  return (
    source?.kind === "import" &&
    Boolean(source.external_id?.startsWith("cmb-mail:") || source.original_text?.startsWith("每日信用管家："))
  );
}

export function bankMailCard(original: string | null, note: string | null): string | undefined {
  const card = /^每日信用管家：\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} CNY \d+\.\d{2} 尾号(\d{4}) 消费 /u.exec(
    original ?? "",
  )?.[1];
  const annotated = /(?:招商银行|招行)信用卡尾号(\d{4})(?!\d)/u.exec(note ?? "")?.[1];
  if (card && annotated && card !== annotated) return undefined;
  return card ?? annotated;
}

type MailPayment = { record_id: string; card: string | undefined; claimed: boolean };
type Match = { action: "new" | "review" } | { action: "link"; recordId: string };

// The store restricts candidates to this subject's confirmed CNY expenses at the same
// instant and amount. A competing order identity cannot take over an existing link.
export function matchBankPayment(clock: string, card: string | undefined, payments: MailPayment[]): Match {
  const possible = payments.filter((p) => !card || !p.card || p.card === card);
  if (!possible.length) return { action: "new" };
  const [only] = possible;
  if (
    possible.length === 1 &&
    only &&
    !only.claimed &&
    card &&
    card === only.card &&
    /[ T]\d{2}:\d{2}:\d{2}/u.test(clock)
  ) {
    return { action: "link", recordId: only.record_id };
  }
  return { action: "review" };
}
