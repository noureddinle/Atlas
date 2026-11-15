/** Process liveness only; backend availability must not restart the dashboard. */
export function GET() {
  return Response.json({ status: "ok" }, { headers: { "cache-control": "no-store" } });
}
