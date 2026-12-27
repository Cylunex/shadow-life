// A batch can resolve successfully while individual jobs failed. Never log
// the returned objects, which may contain processor messages or record IDs.
export function logProcessingBatch(
  task: "updateLibrary" | "updateRecordings",
  results: readonly { state: string }[],
  log: (message: string) => void = console.log,
): void {
  if (!results.length) return;
  const completed = results.filter((result) => result.state === "completed").length;
  const failed = results.filter((result) => result.state === "failed").length;
  const superseded = results.filter((result) => result.state === "superseded").length;
  log(JSON.stringify({ event: "worker.processing.batch", task, completed, failed, superseded }));
}
