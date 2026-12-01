import "server-only";
import * as Sentry from "@sentry/nextjs";
import {
  rangeBoundsUtc,
  resolveTimeZone,
  standupRange,
  todayInZone,
  type DateRange,
} from "./dates";
import { listCarriedBlockers, listEntriesInRange } from "./db/queries/entries";
import { insertGeneration } from "./db/queries/generations";
import {
  claimAutoStandup,
  releaseAutoStandup,
  upsertSettings,
  type UserWithSettings,
} from "./db/queries/users";
import type { Generation, StandupFormat } from "./db/schema";
import { outputToSlack } from "./generate/output";
import { buildOutput, toOutputEntry } from "./generate/plain";
import { decryptSecret } from "./integrations/crypto";
import { syncUserActivity } from "./integrations/sync";
import { isAutoStandupDue } from "./reminder";
import { postToSlack } from "./slack";

/**
 * Writes a standup for `range` from its entries, plus blockers from earlier days
 * that are still open or were resolved during it. Null when there's nothing to say.
 */
export async function composeStandup(
  userId: string,
  { range, tz, format }: { range: DateRange; tz: string; format: StandupFormat },
): Promise<{ output: string; entryCount: number } | null> {
  const [rows, carried] = await Promise.all([
    listEntriesInRange(userId, range),
    listCarriedBlockers(userId, range, rangeBoundsUtc(range, tz).start),
  ]);
  if (rows.length === 0 && carried.length === 0) return null;
  const output = buildOutput("standup", {
    entries: [...carried, ...rows].map((e) => toOutputEntry(e, tz)),
    range,
    format,
  });
  return { output, entryCount: rows.length };
}

export type AutoStandupResult =
  | { status: "not_due" | "already_ran" | "empty" }
  | { status: "drafted"; generation: Generation; slack: "off" | "posted" | "failed" };

/**
 * The morning auto-standup for one user: imports fresh GitHub, Jira and Confluence activity,
 * writes the standup, saves it to History, and posts it to Slack when a webhook is
 * set. Runs at most once per local day, however many times it's called.
 */
export async function runAutoStandup(
  user: UserWithSettings,
  { now = new Date(), sync = true }: { now?: Date; sync?: boolean } = {},
): Promise<AutoStandupResult> {
  const { settings } = user;
  const tz = resolveTimeZone(user.timezone);
  const today = todayInZone(tz, now);
  if (
    !settings.autoStandupEnabled ||
    !isAutoStandupDue({
      now,
      timezone: tz,
      time: settings.autoStandupTime,
      lastOn: settings.lastAutoStandupOn,
    })
  ) {
    return { status: "not_due" };
  }
  if (!(await claimAutoStandup(user.id, today))) return { status: "already_ran" };

  const range = standupRange(tz, now);
  let generation: Generation;
  let output: string;
  try {
    if (sync) {
      await syncUserActivity(user.id, { range, tz, aiSummaries: settings.aiSummaries, now });
    }
    const standup = await composeStandup(user.id, { range, tz, format: settings.standupFormat });
    if (!standup) {
      // Nothing logged yet: try again on the next run, once there's something to say.
      await releaseAutoStandup(user.id, today);
      return { status: "empty" };
    }
    output = standup.output;
    generation = await insertGeneration({
      id: crypto.randomUUID(),
      userId: user.id,
      type: "standup",
      rangeStart: range.start,
      rangeEnd: range.end,
      output,
      auto: true,
    });
  } catch (error) {
    // Nothing was saved, so hand the day back for the next run to try again.
    await releaseAutoStandup(user.id, today).catch(() => {});
    Sentry.captureException(error, { tags: { area: "auto-standup" } });
    throw error;
  }

  return { status: "drafted", generation, slack: await deliverToSlack(user, output) };
}

/** Posts a drafted standup to the user's Slack webhook, and records why if it fails. */
async function deliverToSlack(
  user: UserWithSettings,
  output: string,
): Promise<"off" | "posted" | "failed"> {
  const sealed = user.settings.slackWebhook;
  if (!sealed) return "off";
  let webhook: string;
  try {
    webhook = decryptSecret(sealed);
  } catch {
    await upsertSettings(user.id, {
      slackLastError: "The saved webhook can't be read any more. Add it again.",
    });
    return "failed";
  }
  const posted = await postToSlack(webhook, outputToSlack(output));
  await upsertSettings(user.id, { slackLastError: posted.ok ? null : posted.error });
  return posted.ok ? "posted" : "failed";
}
