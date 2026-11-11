/** Stop the local sidecar so a completed migration can finish its Cloud Run task. */
export async function stopCloudSqlProxy(): Promise<void> {
  const response = await fetch("http://127.0.0.1:9091/quitquitquit", {
    method: "POST",
    signal: AbortSignal.timeout(5_000),
    redirect: "error",
  });

  await response.body?.cancel();
  if (!response.ok) throw new Error("Cloud SQL proxy shutdown failed.");
}
