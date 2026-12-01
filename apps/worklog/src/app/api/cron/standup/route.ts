import { isCronAuthorized } from "@/lib/cron";
import { listAutoStandupUsers } from "@/lib/db/queries/users";
import { runAutoStandup } from "@/lib/standup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Stop starting new users once this much of maxDuration is used, so the response still goes out. */
const TIME_BUDGET_MS = 45_000;
const CONCURRENCY = 3;

/**
 * GET /api/cron/standup writes the morning standup for everyone whose auto-standup
 * time has passed today (weekdays, in their zone) and hasn't run yet, and posts it
 * to Slack where a webhook is set. Call it hourly with `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return Response.json({ message: "Unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  const users = await listAutoStandupUsers();
  const counts = { users: users.length, drafted: 0, posted: 0, slackFailed: 0, failed: 0 };
  let next = 0;

  const worker = async () => {
    while (next < users.length && Date.now() - started < TIME_BUDGET_MS) {
      const user = users[next++]!;
      try {
        const result = await runAutoStandup(user);
        if (result.status !== "drafted") continue;
        counts.drafted++;
        if (result.slack === "posted") counts.posted++;
        if (result.slack === "failed") counts.slackFailed++;
      } catch {
        // Already reported to Sentry; the day is handed back so the next run retries.
        counts.failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, users.length) }, worker));

  return Response.json(counts);
}
