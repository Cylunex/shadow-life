import { PostgresUnitOfWork } from "@shadow/database";

export function createApiUnitOfWork(
  connectionString: string,
  report: (line: string) => void = console.error,
) {
  const unitOfWork = new PostgresUnitOfWork({ connectionString });
  // pg already evicts the failed idle client. Only handle the pool notification,
  // leaving query errors with the caller and credentials out of the log.
  unitOfWork.pool.on("error", (error) => {
    const code = "code" in error ? error.code : undefined;
    const safe =
      typeof code === "string" &&
      /^(?:[0-9][A-Z0-9]{4}|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EPIPE)$/u.test(code);
    report(JSON.stringify({ event: "api.error", task: "database_pool", ...(safe ? { code } : {}) }));
  });
  return unitOfWork;
}
