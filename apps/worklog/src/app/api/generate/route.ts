import { randomUUID } from "node:crypto";
import { currentUserId } from "@/lib/auth";
import { listEntriesInRange } from "@/lib/db/queries/entries";
import { insertGeneration } from "@/lib/db/queries/generations";
import { getUserWithSettings } from "@/lib/db/queries/users";
import { resolveTimeZone } from "@/lib/dates";
import { buildOutput, toOutputEntry } from "@/lib/generate/plain";
import { composeStandup } from "@/lib/standup";
import { generateRequestSchema } from "@/lib/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type GenerateErrorCode = "UNAUTHORIZED" | "INVALID_REQUEST" | "EMPTY_RANGE";

export type GenerateResult = { id: string; output: string; entryCount: number };

function fail(status: number, code: GenerateErrorCode, message: string) {
  return Response.json({ code, message }, { status });
}

export async function POST(request: Request) {
  const userId = await currentUserId();
  if (!userId) return fail(401, "UNAUTHORIZED", "Sign in to generate.");

  const parsed = generateRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return fail(400, "INVALID_REQUEST", parsed.error.issues[0]?.message ?? "Invalid request");
  }
  const { type, range } = parsed.data;

  const user = await getUserWithSettings(userId);
  if (!user) return fail(401, "UNAUTHORIZED", "Sign in to generate.");

  const tz = resolveTimeZone(user.timezone);
  const format = parsed.data.format ?? user.settings.standupFormat;
  let built: { output: string; entryCount: number } | null;
  if (type === "standup") {
    // Standups also carry blockers from earlier days that are still open.
    built = await composeStandup(userId, { range, tz, format });
  } else {
    const rows = await listEntriesInRange(userId, range);
    built = rows.length
      ? {
          output: buildOutput(type, {
            entries: rows.map((r) => toOutputEntry(r, tz)),
            range,
            format,
          }),
          entryCount: rows.length,
        }
      : null;
  }
  if (!built) return fail(422, "EMPTY_RANGE", "No entries in this range.");
  const { output, entryCount } = built;
  const row = await insertGeneration({
    id: randomUUID(),
    userId,
    type,
    rangeStart: range.start,
    rangeEnd: range.end,
    output,
  });

  const result: GenerateResult = { id: row.id, output, entryCount };
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
