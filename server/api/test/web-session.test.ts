import assert from "node:assert/strict";
import test from "node:test";
import { Hono } from "hono";
import { authMiddleware, verifiedIdentityContext } from "../src/auth.js";
import { installWebSessionRoutes } from "../src/web-session.js";

test("web login establishes a signed PKCE transaction", async () => {
  const app = new Hono();
  installWebSessionRoutes(app, {
    authorizationUrl: "https://id.example.com/authorize",
    tokenUrl: "https://id.example.com/token",
    clientId: "shadow-life",
    redirectUri: "https://life.example.com/auth/callback",
    webOrigin: "https://life.example.com",
    sessionSecret: "test-secret-with-enough-entropy",
  });
  const response = await app.request("/auth/login");
  assert.equal(response.status, 302);
  const location = new URL(response.headers.get("location")!);
  assert.equal(location.origin, "https://id.example.com");
  assert.equal(location.searchParams.get("code_challenge_method"), "S256");
  assert.ok(location.searchParams.get("state"));
  assert.ok(location.searchParams.get("code_challenge"));
  const cookies = response.headers.get("set-cookie") ?? "";
  assert.match(cookies, /shadow_oidc_state=/u);
  assert.match(cookies, /HttpOnly/u);
  assert.match(cookies, /Secure/u);
  assert.equal((await app.request("/auth/callback?code=forged&state=forged")).status, 401);
});

test("cookie writes require the configured same origin", async () => {
  const app = new Hono();
  app.use(
    "/api/*",
    authMiddleware({
      development: false,
      issuer: "https://id.example.com",
      audience: "life",
      jwksUrl: "https://id.example.com/jwks",
      webOrigin: "https://life.example.com",
    }),
  );
  app.post("/api/write", (context) => context.text("ok"));
  const response = await app.request("/api/write", {
    method: "POST",
    headers: { cookie: "shadow_access_token=fake", origin: "https://evil.example.com" },
  });
  assert.equal(response.status, 403);
  assert.equal(((await response.json()) as { code: string }).code, "permission_denied");
});

test("client write epochs are parsed before execution", async () => {
  const app = new Hono();
  app.use("/api/*", authMiddleware({ development: true }));
  app.post("/api/write", (context) => context.json(context.get("requestContext").writeEpochs));
  const ok = await app.request("/api/write", {
    method: "POST",
    headers: { authorization: "Bearer dev:subject_example", "x-shadow-write-epochs": "health=3,ledger=7" },
  });
  assert.deepEqual(await ok.json(), { health: 3, ledger: 7 });
  assert.equal(
    (
      await app.request("/api/write", {
        method: "POST",
        headers: { authorization: "Bearer dev:subject_example", "x-shadow-write-epochs": "ledger=old" },
      })
    ).status,
    422,
  );
});

test("trusted proxy auth accepts only the configured internal secret", async () => {
  const app = new Hono();
  app.use(
    "/api/*",
    authMiddleware({
      development: false,
      proxyAuth: { secret: "proxy-secret-that-is-at-least-32-characters", subjectId: "subject_personal" },
    }),
  );
  app.get("/api/context", (context) => context.json(context.get("requestContext")));
  assert.equal((await app.request("/api/context")).status, 401);
  assert.equal(
    (await app.request("/api/context", { headers: { "x-shadow-proxy-secret": "wrong-secret" } })).status,
    401,
  );
  const response = await app.request("/api/context", {
    headers: { "x-shadow-proxy-secret": "proxy-secret-that-is-at-least-32-characters" },
  });
  assert.equal(response.status, 200);
  const body = (await response.json()) as Record<string, unknown>;
  assert.equal(body.actorId, "subject_personal");
  assert.equal(body.subjectId, "subject_personal");
  assert.equal(body.clientId, "client_trusted_proxy");
  assert.equal(typeof body.traceId, "string");
});

test("proxy runtime attribution requires the internal secret and a configured client", async () => {
  const app = new Hono(),
    secret = "proxy-secret-that-is-at-least-32-characters";
  app.use(
    "/api/*",
    authMiddleware({
      development: true,
      proxyAuth: { secret, subjectId: "subject_personal", clientIds: ["client_hermes", "client_openclaw"] },
    }),
  );
  app.get("/api/context", (context) => context.json(context.get("requestContext")));
  const identity = { "x-shadow-proxy-client-id": "client_hermes" };
  assert.equal((await app.request("/api/context", { headers: identity })).status, 401);
  const valid = await app.request("/api/context", {
    headers: { ...identity, "x-shadow-proxy-secret": secret },
  });
  assert.equal(((await valid.json()) as any).clientId, "client_hermes");
  assert.equal(
    (
      await app.request("/api/context", {
        headers: { "x-shadow-proxy-secret": secret, "x-shadow-proxy-client-id": "client_forged" },
      })
    ).status,
    403,
  );
  const bearer = await app.request("/api/context", {
    headers: { ...identity, authorization: "Bearer dev:subject_personal" },
  });
  assert.equal(((await bearer.json()) as any).clientId, "client_development");
});

test("RFC 9068 claims use a server-owned opaque-subject mapping", () => {
  const now = Math.floor(Date.now() / 1000),
    context = verifiedIdentityContext(
      {
        iss: "https://identity.example.com",
        sub: "opaque.Pairwise/Subject",
        aud: "life-api",
        exp: now + 300,
        iat: now,
        jti: "token-1",
        client_id: "life-android",
        effects: ["life.meal.read", "unknown.effect"],
        name: "测试用户",
      },
      { typ: "at+jwt", alg: "RS256" },
      {
        issuer: "https://identity.example.com",
        environmentId: "test",
        allowedClients: ["life-android"],
        identitySubjects: { "opaque.Pairwise/Subject": "subject_personal" },
      },
    );
  assert.equal(context.actorId, "opaque.Pairwise/Subject");
  assert.equal(context.subjectId, "subject_personal");
  assert.deepEqual([...context.effects], ["life.meal.read"]);
  assert.equal(context.displayName, "测试用户");
});

test("single-user native clients receive only their server-owned subject and effect policy", () => {
  const now = Math.floor(Date.now() / 1000),
    options = {
      issuer: "https://identity.example.com",
      environmentId: "production",
      allowedClients: ["life-android"],
      clientSubjects: { "life-android": "subject_personal" },
      clientEffects: { "life-android": new Set(["life.meal.read", "health.measurement.read"]) },
    };
  const context = verifiedIdentityContext(
    {
      iss: "https://identity.example.com",
      sub: "new-pairwise-subject",
      aud: "life-api",
      exp: now + 300,
      iat: now,
      jti: "token-2",
      client_id: "life-android",
      scope: "openid profile offline_access",
    },
    { typ: "at+jwt", alg: "RS256" },
    options,
  );
  assert.equal(context.actorId, "new-pairwise-subject");
  assert.equal(context.subjectId, "subject_personal");
  assert.deepEqual([...context.effects], ["life.meal.read", "health.measurement.read"]);
  const narrowed = verifiedIdentityContext(
    {
      iss: "https://identity.example.com",
      sub: "new-pairwise-subject",
      aud: "life-api",
      exp: now + 300,
      iat: now,
      jti: "token-3",
      client_id: "life-android",
      effects: ["life.meal.read", "money.entry.write"],
    },
    { typ: "at+jwt", alg: "RS256" },
    options,
  );
  assert.deepEqual([...narrowed.effects], ["life.meal.read"]);
});

test("identity claims reject ID tokens, missing client ids and unlinked subjects", () => {
  const now = Math.floor(Date.now() / 1000),
    base = {
      iss: "https://identity.example.com",
      sub: "opaque-sub",
      aud: "life-api",
      exp: now + 300,
      iat: now,
      jti: "token-1",
      client_id: "life-android",
      effects: ["life.meal.read"],
    },
    options = {
      issuer: "https://identity.example.com",
      allowedClients: ["life-android"],
      identitySubjects: { "opaque-sub": "subject_personal" },
    };
  assert.throws(() => verifiedIdentityContext(base, { typ: "JWT", alg: "RS256" }, options), /RFC 9068/u);
  const { client_id: _, ...missingClient } = base;
  assert.throws(
    () => verifiedIdentityContext(missingClient, { typ: "at+jwt", alg: "RS256" }, options),
    /required/u,
  );
  assert.throws(
    () => verifiedIdentityContext({ ...base, sub: "another-sub" }, { typ: "at+jwt", alg: "RS256" }, options),
    /linked/u,
  );
});

test("authentication middleware does not relabel downstream failures as invalid tokens", async () => {
  const app = new Hono();
  app.use("/api/*", authMiddleware({ development: true }));
  app.get("/api/failure", () => {
    throw new Error("domain failed");
  });
  app.onError(() => new Response("domain failed", { status: 500 }));
  const response = await app.request("/api/failure", {
    headers: { authorization: "Bearer dev:subject_example" },
  });
  assert.equal(response.status, 500);
  assert.equal(await response.text(), "domain failed");
});
