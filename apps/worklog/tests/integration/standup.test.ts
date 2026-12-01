import { afterEach, describe, expect, it, vi } from "vitest";
import { listGenerations } from "@/lib/db/queries/generations";
import { getUserWithSettings, upsertSettings } from "@/lib/db/queries/users";
import { encryptSecret } from "@/lib/integrations/crypto";
import { runAutoStandup } from "@/lib/standup";
import { createUser, seedEntries } from "./helpers";

process.env.AUTH_SECRET ??= "integration-test-secret-000000000000";

// Wednesday 30 Sep 2026, 09:15 in UTC. The standup covers Tue 29 and Wed 30.
const NOW = new Date("2026-09-30T09:15:00Z");
const HOOK = "https://hooks.slack.com/services/T000/B000/XXXXXXXX";

async function autoUser(settings: Parameters<typeof upsertSettings>[1] = {}) {
  const u = await createUser({ timezone: "UTC" });
  await upsertSettings(u.id, {
    autoStandupEnabled: true,
    autoStandupTime: "09:00:00",
    ...settings,
  });
  return u;
}

const load = async (id: string) => (await getUserWithSettings(id))!;

afterEach(() => vi.unstubAllGlobals());

describe("runAutoStandup", () => {
  it("writes the standup once, with blockers carried from earlier days", async () => {
    const u = await autoUser();
    await seedEntries(u.id, [
      { entryDate: "2026-09-24", text: "Waiting on DB creds", isBlocker: true },
      { entryDate: "2026-09-29", text: "Shipped CSV export" },
      { entryDate: "2026-09-30", text: "Sprint planning" },
    ]);

    const first = await runAutoStandup(await load(u.id), { now: NOW });
    expect(first).toMatchObject({ status: "drafted", slack: "off" });
    if (first.status !== "drafted") return;
    expect(first.generation).toMatchObject({
      auto: true,
      type: "standup",
      rangeStart: "2026-09-29",
      rangeEnd: "2026-09-30",
    });
    expect(first.generation.output).toBe(
      [
        "**Yesterday**",
        "– Shipped CSV export",
        "",
        "**Today**",
        "– Sprint planning",
        "",
        "**Blockers**",
        "– Waiting on DB creds (since 24 Sep)",
      ].join("\n"),
    );

    // A copy of the user read before the run (as a racing cron or Today render holds)
    // still can't write it twice: the claim in the database decides.
    const fresh = await load(u.id);
    const stale = { ...fresh, settings: { ...fresh.settings, lastAutoStandupOn: null } };
    expect((await runAutoStandup(stale, { now: NOW })).status).toBe("already_ran");
    expect(await runAutoStandup(await load(u.id), { now: NOW })).toEqual({ status: "not_due" });
    expect(await listGenerations(u.id)).toHaveLength(1);
  });

  it("waits for its time, skips weekends, and does nothing when switched off", async () => {
    const u = await autoUser({ autoStandupTime: "10:00:00" });
    await seedEntries(u.id, [{ entryDate: "2026-09-30", text: "Sprint planning" }]);
    expect((await runAutoStandup(await load(u.id), { now: NOW })).status).toBe("not_due");
    const saturday = new Date("2026-10-03T11:00:00Z");
    expect((await runAutoStandup(await load(u.id), { now: saturday })).status).toBe("not_due");
    await upsertSettings(u.id, { autoStandupEnabled: false });
    const later = new Date("2026-09-30T11:00:00Z");
    expect((await runAutoStandup(await load(u.id), { now: later })).status).toBe("not_due");
    expect(await listGenerations(u.id)).toEqual([]);
  });

  it("tries again later when there was nothing to write yet", async () => {
    const u = await autoUser();
    expect((await runAutoStandup(await load(u.id), { now: NOW })).status).toBe("empty");
    expect((await load(u.id)).settings.lastAutoStandupOn).toBeNull();
    await seedEntries(u.id, [{ entryDate: "2026-09-30", text: "Sprint planning" }]);
    expect((await runAutoStandup(await load(u.id), { now: NOW })).status).toBe("drafted");
  });

  it("posts to Slack in Slack's format, and records a failure without losing the draft", async () => {
    const u = await autoUser({ slackWebhook: encryptSecret(HOOK) });
    await seedEntries(u.id, [{ entryDate: "2026-09-30", text: "Fixed <script> escaping" }]);
    const fetch = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetch);

    expect(await runAutoStandup(await load(u.id), { now: NOW })).toMatchObject({ slack: "posted" });
    const body = JSON.parse(
      (fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(body.text).toContain("*Today*\n• Fixed &lt;script&gt; escaping");

    const v = await autoUser({ slackWebhook: encryptSecret(HOOK) });
    await seedEntries(v.id, [{ entryDate: "2026-09-30", text: "Sprint planning" }]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("channel_is_archived", { status: 410 })),
    );
    expect(await runAutoStandup(await load(v.id), { now: NOW })).toMatchObject({
      status: "drafted",
      slack: "failed",
    });
    expect((await load(v.id)).settings.slackLastError).toBe(
      "Slack refused the post (410: channel_is_archived).",
    );
    expect(await listGenerations(v.id)).toHaveLength(1);
  });
});
