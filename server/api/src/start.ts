import { serve } from "@hono/node-server";
import { AgentRepository } from "@shadow/database";
import {
  ChatCompletionRuntimeAdapter,
  HttpRuntimeAdapter,
  UnavailableRuntimeAdapter,
} from "@shadow/agent-adapter";
import { CommandExecutor, QueryService, sha256Fingerprinter, systemClock, uuidIds } from "@shadow/kernel";
import { createApp } from "./app.js";
import { createApiUnitOfWork } from "./api-database.js";
import { supportedLifeEffects } from "./auth.js";
import { loadProjectLinks } from "./project-links.js";

const connectionString = process.env.DATABASE_URL;
if (connectionString === undefined) throw new Error("DATABASE_URL is required");
const unitOfWork = createApiUnitOfWork(connectionString);
const executor = new CommandExecutor({
  unitOfWork,
  ids: uuidIds,
  clock: systemClock,
  fingerprinter: sha256Fingerprinter,
});
const modelConfigured = [
  process.env.SHADOW_MODEL_URL,
  process.env.SHADOW_MODEL_API_KEY,
  process.env.SHADOW_MODEL_NAME,
].filter(Boolean).length;
if (modelConfigured > 0 && modelConfigured < 3)
  throw new Error(
    "Complete SHADOW_MODEL_URL, SHADOW_MODEL_API_KEY and SHADOW_MODEL_NAME settings are required",
  );
if (process.env.SHADOW_MODEL_THINKING && !["disabled", "enabled"].includes(process.env.SHADOW_MODEL_THINKING))
  throw new Error("Invalid SHADOW_MODEL_THINKING setting");
const runtime = process.env.SHADOW_RUNTIME_URL
  ? new HttpRuntimeAdapter({
      url: process.env.SHADOW_RUNTIME_URL,
      ...(process.env.SHADOW_RUNTIME_TOKEN ? { token: process.env.SHADOW_RUNTIME_TOKEN } : {}),
    })
  : modelConfigured === 3
    ? new ChatCompletionRuntimeAdapter({
        url: process.env.SHADOW_MODEL_URL!,
        apiKey: process.env.SHADOW_MODEL_API_KEY!,
        model: process.env.SHADOW_MODEL_NAME!,
        ...(process.env.SHADOW_MODEL_THINKING
          ? { thinking: process.env.SHADOW_MODEL_THINKING as "disabled" | "enabled" }
          : {}),
      })
    : new UnavailableRuntimeAdapter();
function identitySubjects(value: string | undefined): Record<string, string> | undefined {
  if (!value) return undefined;
  const parsed = JSON.parse(value) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error("SHADOW_IDENTITY_SUBJECTS must be a JSON object");
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (
    entries.some(([key, item]) => !key || typeof item !== "string" || !/^[a-z][a-z0-9_]{7,127}$/u.test(item))
  )
    throw new Error("SHADOW_IDENTITY_SUBJECTS contains an invalid mapping");
  return Object.fromEntries(entries) as Record<string, string>;
}
const subjectMap = identitySubjects(process.env.SHADOW_IDENTITY_SUBJECTS);
const clientSubjects = identitySubjects(process.env.SHADOW_OIDC_CLIENT_SUBJECTS);
function oidcClientEffects(value: string | undefined): Record<string, ReadonlySet<string>> | undefined {
  if (!value) return undefined;
  const parsed = JSON.parse(value) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error("SHADOW_OIDC_CLIENT_EFFECTS must be a JSON object");
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (
    entries.some(
      ([clientId, effects]) =>
        !clientId ||
        !Array.isArray(effects) ||
        effects.length === 0 ||
        effects.some((effect) => typeof effect !== "string" || !supportedLifeEffects.has(effect)),
    )
  )
    throw new Error("SHADOW_OIDC_CLIENT_EFFECTS contains an invalid client policy");
  return Object.fromEntries(entries.map(([clientId, effects]) => [clientId, new Set(effects as string[])]));
}
const clientEffects = oidcClientEffects(process.env.SHADOW_OIDC_CLIENT_EFFECTS);
const auth =
  process.env.SHADOW_OIDC_ISSUER && process.env.SHADOW_OIDC_AUDIENCE && process.env.SHADOW_OIDC_JWKS_URL
    ? {
        issuer: process.env.SHADOW_OIDC_ISSUER,
        audience: process.env.SHADOW_OIDC_AUDIENCE,
        jwksUrl: process.env.SHADOW_OIDC_JWKS_URL,
        environmentId: process.env.SHADOW_ENVIRONMENT_ID ?? "default",
        ...(process.env.SHADOW_OIDC_ALLOWED_CLIENTS
          ? {
              allowedClients: process.env.SHADOW_OIDC_ALLOWED_CLIENTS.split(",")
                .map((value) => value.trim())
                .filter(Boolean),
            }
          : {}),
        ...(subjectMap ? { identitySubjects: subjectMap } : {}),
        ...(clientSubjects ? { clientSubjects } : {}),
        ...(clientEffects ? { clientEffects } : {}),
        ...(process.env.SHADOW_WEB_ORIGIN ? { webOrigin: process.env.SHADOW_WEB_ORIGIN } : {}),
      }
    : undefined;
const proxyAuth =
  process.env.SHADOW_PROXY_AUTH_SECRET && process.env.SHADOW_PROXY_SUBJECT_ID
    ? {
        secret: process.env.SHADOW_PROXY_AUTH_SECRET,
        subjectId: process.env.SHADOW_PROXY_SUBJECT_ID,
        clientIds: (process.env.SHADOW_PROXY_CLIENT_IDS ?? "")
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
      }
    : undefined;
const webSession =
  process.env.SHADOW_OIDC_AUTHORIZATION_URL &&
  process.env.SHADOW_OIDC_TOKEN_URL &&
  process.env.SHADOW_OIDC_CLIENT_ID &&
  process.env.SHADOW_OIDC_REDIRECT_URI &&
  process.env.SHADOW_WEB_ORIGIN &&
  process.env.SHADOW_SESSION_SECRET
    ? {
        authorizationUrl: process.env.SHADOW_OIDC_AUTHORIZATION_URL,
        tokenUrl: process.env.SHADOW_OIDC_TOKEN_URL,
        clientId: process.env.SHADOW_OIDC_CLIENT_ID,
        redirectUri: process.env.SHADOW_OIDC_REDIRECT_URI,
        webOrigin: process.env.SHADOW_WEB_ORIGIN,
        sessionSecret: process.env.SHADOW_SESSION_SECRET,
        ...(process.env.SHADOW_OIDC_CLIENT_SECRET
          ? { clientSecret: process.env.SHADOW_OIDC_CLIENT_SECRET }
          : {}),
      }
    : undefined;
const configuredProjectLinks = loadProjectLinks(
  process.env.SHADOW_PROJECT_LINKS,
  process.env.SHADOW_PROJECT_LINKS_FILE,
  {
    foliantUrl: process.env.SHADOW_FOLIANT_URL,
    gardenUrl: process.env.SHADOW_GARDEN_URL,
  },
);
if (
  process.env.NODE_ENV === "production" &&
  !proxyAuth &&
  (!auth || !webSession || (!subjectMap && !clientSubjects) || !auth.allowedClients?.length)
)
  throw new Error(
    "Production requires complete OIDC, client allowlist and subject mapping settings or trusted proxy auth settings",
  );
const app = createApp({
  unitOfWork,
  executor,
  queries: new QueryService(unitOfWork),
  developmentAuth: process.env.SHADOW_DEV_AUTH === "true",
  projectLinks: configuredProjectLinks,
  ...(auth || proxyAuth ? { auth: { ...auth, ...(proxyAuth ? { proxyAuth } : {}) } } : {}),
  ...(webSession ? { webSession } : {}),
  agent: { repository: new AgentRepository(unitOfWork.pool), runtime, nextId: (type) => uuidIds.next(type) },
});
const port = Number(process.env.PORT ?? "8787");
const hostname = process.env.HOST ?? "127.0.0.1";
serve({ fetch: app.fetch, port, hostname }, (info) =>
  console.log(`Shadow API listening on http://${hostname}:${info.port}`),
);
