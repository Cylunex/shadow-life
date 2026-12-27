import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { capabilityRegistry } from "../src/registry.js";
import { createHash } from "node:crypto";
import { buildAgentCatalogDocument } from "../src/agent-catalog.js";
import { mcpCommandInputSchema, mcpQueryInputSchema } from "../src/mcp-schemas.js";
import {
  recurringSuggestionsResultSchema,
  healthWeekResultSchema,
  agentThreadMessagesResultSchema,
  agentThreadsResultSchema,
  projectDirectoryResultSchema,
} from "../src/schemas.js";

const { values: options } = parseArgs({
  options: { scope: { type: "string", default: "all" }, check: { type: "boolean", default: false } },
  strict: true,
});
if (options.scope !== "all" && options.scope !== "shared")
  throw new Error("Contract generation scope must be all or shared.");
const output = resolve(import.meta.dirname, "../generated");
const registry = Object.fromEntries(
  Object.values(capabilityRegistry).map((capability) => [
    capability.name,
    {
      name: capability.name,
      description: capability.description,
      possible_effects: capability.possibleEffects,
      idempotency: capability.idempotency,
      status_query: capability.statusQuery,
      input_schema: z.toJSONSchema(capability.inputSchema),
      command_schema: z.toJSONSchema(capability.commandSchema),
      result_schema: z.toJSONSchema(capability.resultSchema),
    },
  ]),
);
const target = resolve(output, "capabilities.json");
const content = `${JSON.stringify({ capabilities: registry }, null, 2)}\n`;
const catalogDocument = buildAgentCatalogDocument();
const catalogTarget = resolve(output, "agent-catalog.json");
const mcpTarget = resolve(output, "mcp-dispatch.json");
const mcpContent = `${JSON.stringify({ "life.query": z.toJSONSchema(mcpQueryInputSchema), "life.command": z.toJSONSchema(mcpCommandInputSchema) }, null, 2)}\n`;
const catalogContent = `${JSON.stringify({ catalog_revision: createHash("sha256").update(JSON.stringify(catalogDocument)).digest("hex"), ...catalogDocument, capabilities: catalogDocument.capabilities.map((item) => ({ ...item, matched_terms: [] })) }, null, 2)}\n`;
const artifacts = [
  { path: target, content },
  { path: catalogTarget, content: catalogContent },
  { path: mcpTarget, content: mcpContent },
];
const httpResults = {
  "money.recurring_suggestions": z.toJSONSchema(recurringSuggestionsResultSchema),
  "health.week": z.toJSONSchema(healthWeekResultSchema),
  "agent.threads": z.toJSONSchema(agentThreadsResultSchema),
  "agent.thread_messages": z.toJSONSchema(agentThreadMessagesResultSchema),
  "projects.directory": z.toJSONSchema(projectDirectoryResultSchema),
};
artifacts.push({
  path: resolve(output, "http-results.json"),
  content: `${JSON.stringify(httpResults, null, 2)}\n`,
});
for (const artifact of artifacts) {
  if (options.check) {
    const current = await readFile(artifact.path, "utf8").catch(() => "");
    if (current !== artifact.content) {
      console.error(
        `Generated contracts are stale: ${artifact.path}. Run pnpm --filter @shadow/contracts ${options.scope === "shared" ? "generate:shared" : "generate"}.`,
      );
      process.exit(1);
    }
  } else {
    await mkdir(dirname(artifact.path), { recursive: true });
    await writeFile(artifact.path, artifact.content);
  }
}
