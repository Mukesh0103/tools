import { describe, expect, it } from "vitest";
import * as entryQ from "@/lib/db/queries/entries";
import * as genQ from "@/lib/db/queries/generations";
import {
  claimAutoStandup,
  deleteUser,
  getUserWithSettings,
  releaseAutoStandup,
  upsertSettings,
} from "@/lib/db/queries/users";
import { createUser, seedEntries } from "./helpers";

describe("entries", () => {
  it("never returns or modifies another user's entries", async () => {
    const alice = await createUser();
    const bob = await createUser();
    const [row] = await seedEntries(alice.id, [{ entryDate: "2026-09-29", text: "Alice's work" }]);

    expect(await entryQ.listEntriesForDay(bob.id, "2026-09-29")).toEqual([]);
    expect(await entryQ.listTimeline(bob.id)).toEqual({ entries: [], hasMore: false });
    expect(
      await entryQ.updateEntry(bob.id, row!.id, { text: "hijacked", isBlocker: false }),
    ).toBeUndefined();
    expect(await entryQ.deleteEntry(bob.id, row!.id)).toBeUndefined();
    expect((await entryQ.listEntriesForDay(alice.id, "2026-09-29"))[0]?.text).toBe("Alice's work");
  });

  it("reads inclusive date ranges, oldest first", async () => {
    const u = await createUser();
    await seedEntries(u.id, [
      { entryDate: "2026-09-27", text: "before" },
      { entryDate: "2026-09-28", text: "start", createdAt: new Date("2026-09-28T09:00:00Z") },
      { entryDate: "2026-09-29", text: "end-late", createdAt: new Date("2026-09-29T18:00:00Z") },
      { entryDate: "2026-09-29", text: "end-early", createdAt: new Date("2026-09-29T08:00:00Z") },
      { entryDate: "2026-09-30", text: "after" },
    ]);
    const rows = await entryQ.listEntriesInRange(u.id, { start: "2026-09-28", end: "2026-09-29" });
    expect(rows.map((r) => r.text)).toEqual(["start", "end-early", "end-late"]);
    expect(await entryQ.countEntriesInRange(u.id, { start: "2026-09-28", end: "2026-09-29" })).toBe(
      3,
    );
    expect(await entryQ.hasEntriesOn(u.id, "2026-09-30")).toBe(true);
    expect(await entryQ.hasEntriesOn(u.id, "2026-10-01")).toBe(false);
  });

  it("filters the timeline by search and blockers", async () => {
    const u = await createUser();
    await seedEntries(u.id, [
      { entryDate: "2026-09-29", text: "Fixed 100% CPU in the Invoices API" },
      { entryDate: "2026-09-29", text: "Waiting on DB creds", isBlocker: true },
      { entryDate: "2026-09-28", text: "Paired on flaky tests #infra" },
    ]);
    const texts = async (f: entryQ.TimelineFilter) =>
      (await entryQ.listTimeline(u.id, f)).entries.map((e) => e.text);

    expect(await texts({ q: "invoices" })).toEqual(["Fixed 100% CPU in the Invoices API"]);
    expect(await texts({ q: "100%" })).toEqual(["Fixed 100% CPU in the Invoices API"]);
    expect(await texts({ q: "%" })).toEqual(["Fixed 100% CPU in the Invoices API"]);
    expect(await texts({ q: "#infra" })).toEqual(["Paired on flaky tests #infra"]);
    expect(await texts({ blockersOnly: true })).toEqual(["Waiting on DB creds"]);
  });

  it("pages whole days so 'Show older' never splits one", async () => {
    const u = await createUser();
    await seedEntries(u.id, [
      { entryDate: "2026-09-29", text: "a" },
      { entryDate: "2026-09-29", text: "b" },
      { entryDate: "2026-09-28", text: "c" },
      { entryDate: "2026-09-28", text: "d" },
      { entryDate: "2026-09-27", text: "e" },
    ]);
    const page = await entryQ.listTimeline(u.id, { limit: 3 });
    expect(page.hasMore).toBe(true);
    expect(page.entries.map((e) => e.entryDate)).toEqual(["2026-09-29", "2026-09-29"]);
  });
});

describe("entry counts per day", () => {
  it("counts each day in the range, leaves empty days out, and only sees the user's own", async () => {
    const u = await createUser();
    const other = await createUser();
    await seedEntries(u.id, [
      { entryDate: "2026-09-26", text: "before the range" },
      { entryDate: "2026-09-28", text: "a" },
      { entryDate: "2026-09-28", text: "b", isBlocker: true },
      { entryDate: "2026-09-30", text: "c" },
      { entryDate: "2026-10-02", text: "after the range" },
    ]);
    await seedEntries(other.id, [{ entryDate: "2026-09-28", text: "someone else" }]);

    expect(
      await entryQ.countEntriesByDay(u.id, { start: "2026-09-27", end: "2026-10-01" }),
    ).toEqual({ "2026-09-28": 2, "2026-09-30": 1 });
    expect(
      await entryQ.countEntriesByDay(u.id, { start: "2026-08-01", end: "2026-08-31" }),
    ).toEqual({});
  });
});

describe("blockers", () => {
  it("lists open blockers oldest first, before a given day, for the owner only", async () => {
    const u = await createUser();
    const other = await createUser();
    await seedEntries(u.id, [
      { entryDate: "2026-09-29", text: "today's blocker", isBlocker: true },
      { entryDate: "2026-09-25", text: "oldest", isBlocker: true },
      { entryDate: "2026-09-28", text: "resolved", isBlocker: true, resolvedAt: new Date() },
      { entryDate: "2026-09-27", text: "not a blocker" },
      { entryDate: "2026-09-27", text: "newer", isBlocker: true },
    ]);
    await seedEntries(other.id, [{ entryDate: "2026-09-26", text: "theirs", isBlocker: true }]);

    const texts = async (before?: string) =>
      (await entryQ.listOpenBlockers(u.id, { before })).map((e) => e.text);
    expect(await texts("2026-09-29")).toEqual(["oldest", "newer"]);
    expect(await texts()).toEqual(["oldest", "newer", "today's blocker"]);
  });

  it("resolves and reopens only the owner's blockers, and never a plain line", async () => {
    const u = await createUser();
    const other = await createUser();
    const [blocker, plain] = await seedEntries(u.id, [
      { entryDate: "2026-09-29", text: "Waiting on DB creds", isBlocker: true },
      { entryDate: "2026-09-29", text: "Shipped export" },
    ]);
    const at = new Date("2026-09-30T10:00:00Z");

    expect(await entryQ.setBlockerResolved(other.id, blocker!.id, at)).toBeUndefined();
    expect(await entryQ.setBlockerResolved(u.id, plain!.id, at)).toBeUndefined();
    expect((await entryQ.setBlockerResolved(u.id, blocker!.id, at))?.resolvedAt).toEqual(at);
    expect(await entryQ.listOpenBlockers(u.id)).toEqual([]);
    expect((await entryQ.setBlockerResolved(u.id, blocker!.id, null))?.resolvedAt).toBeNull();
    expect(await entryQ.listOpenBlockers(u.id)).toHaveLength(1);
  });

  it("forgets the resolution when an edit stops a line being a blocker", async () => {
    const u = await createUser();
    const [row] = await seedEntries(u.id, [
      { entryDate: "2026-09-29", text: "Blocked", isBlocker: true, resolvedAt: new Date() },
    ]);
    const kept = await entryQ.updateEntry(u.id, row!.id, {
      text: "Still a blocker",
      isBlocker: true,
    });
    expect(kept?.resolvedAt).not.toBeNull();
    const plain = await entryQ.updateEntry(u.id, row!.id, {
      text: "Not a blocker",
      isBlocker: false,
    });
    expect(plain?.resolvedAt).toBeNull();
  });

  it("carries earlier blockers into a range: still open, or resolved during it", async () => {
    const u = await createUser();
    const since = new Date("2026-09-28T00:00:00Z");
    await seedEntries(u.id, [
      { entryDate: "2026-09-20", text: "open", isBlocker: true },
      {
        entryDate: "2026-09-21",
        text: "resolved during",
        isBlocker: true,
        resolvedAt: new Date("2026-09-28T09:00:00Z"),
      },
      {
        entryDate: "2026-09-22",
        text: "resolved before",
        isBlocker: true,
        resolvedAt: new Date("2026-09-27T09:00:00Z"),
      },
      { entryDate: "2026-09-28", text: "inside the range", isBlocker: true },
    ]);
    const rows = await entryQ.listCarriedBlockers(
      u.id,
      { start: "2026-09-28", end: "2026-09-29" },
      since,
    );
    expect(rows.map((r) => r.text)).toEqual(["open", "resolved during"]);
  });
});

describe("generations", () => {
  it("saves, lists by type, and edits only the owner's outputs", async () => {
    const u = await createUser();
    const other = await createUser();
    const base = {
      userId: u.id,
      rangeStart: "2026-09-28",
      rangeEnd: "2026-09-29",
    };
    const standup = await genQ.insertGeneration({
      ...base,
      id: crypto.randomUUID(),
      type: "standup",
      output: "**Today**\n– A",
    });
    await genQ.insertGeneration({
      ...base,
      id: crypto.randomUUID(),
      type: "weekly",
      output: "**Billing**\nB",
    });

    expect((await genQ.listGenerations(u.id)).length).toBe(2);
    expect((await genQ.listGenerations(u.id, "weekly")).map((g) => g.type)).toEqual(["weekly"]);
    expect(await genQ.getGeneration(other.id, standup.id)).toBeUndefined();
    expect(await genQ.updateGenerationOutput(other.id, standup.id, "nope")).toBe(false);
    expect(await genQ.updateGenerationOutput(u.id, standup.id, "**Today**\n– Edited")).toBe(true);
    expect((await genQ.getGeneration(u.id, standup.id))?.output).toBe("**Today**\n– Edited");
  });
});

describe("users and settings", () => {
  it("returns default settings until saved, then upserts", async () => {
    const u = await createUser();
    expect((await getUserWithSettings(u.id))?.settings).toMatchObject({
      reminderEnabled: false,
      standupFormat: "ytb",
    });
    await upsertSettings(u.id, { reminderEnabled: true, reminderTime: "17:30:00" });
    await upsertSettings(u.id, { standupFormat: "bullets" });
    expect((await getUserWithSettings(u.id))?.settings).toMatchObject({
      reminderEnabled: true,
      reminderTime: "17:30:00",
      standupFormat: "bullets",
    });
  });

  it("claims the auto-standup once per day, and can hand the day back", async () => {
    const u = await createUser();
    await upsertSettings(u.id, { autoStandupEnabled: true });
    expect(await claimAutoStandup(u.id, "2026-09-29")).toBe(true);
    expect(await claimAutoStandup(u.id, "2026-09-29")).toBe(false);
    await releaseAutoStandup(u.id, "2026-09-29");
    const [a, b] = await Promise.all([
      claimAutoStandup(u.id, "2026-09-29"),
      claimAutoStandup(u.id, "2026-09-29"),
    ]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    expect(await claimAutoStandup(u.id, "2026-09-30")).toBe(true);
  });

  it("deletes everything with the account", async () => {
    const u = await createUser();
    await seedEntries(u.id, [{ entryDate: "2026-09-29", text: "gone soon" }]);
    await upsertSettings(u.id, { reminderEnabled: true });
    await deleteUser(u.id);
    expect(await getUserWithSettings(u.id)).toBeUndefined();
    expect(await entryQ.listAllEntries(u.id)).toEqual([]);
  });
});
