import { beforeEach, describe, expect, it, vi } from "vitest";
import { listEntriesForDay } from "@/lib/db/queries/entries";
import { getUserWithSettings } from "@/lib/db/queries/users";
import { todayInZone } from "@/lib/dates";
import { createUser } from "./helpers";

let currentUser = "";
vi.mock("@/lib/auth", () => ({
  requireUserId: async () => currentUser,
  currentUserId: async () => currentUser || null,
  signOut: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { createEntry, deleteEntry, resolveBlocker, restoreEntry, updateEntry } =
  await import("@/server/actions/entries");
const { adoptBrowserTimezone, dismissReminder, saveSettings } =
  await import("@/server/actions/settings");

beforeEach(async () => {
  currentUser = (await createUser({ timezone: "Asia/Kolkata" })).id;
});

describe("entry actions", () => {
  it("parses blockers on create, keeps hashtags as text, and returns the local time", async () => {
    const today = todayInZone("Asia/Kolkata");
    const res = await createEntry({
      raw: "Waiting on DB creds #billing !blocker",
      entryDate: today,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data).toMatchObject({
      text: "Waiting on DB creds #billing",
      isBlocker: true,
      entryDate: today,
    });
    expect(res.data.time).toMatch(/^\d{2}:\d{2}$/);
    expect(await listEntriesForDay(currentUser, today)).toHaveLength(1);
  });

  it("keeps the client-generated id so optimistic rows match", async () => {
    const id = crypto.randomUUID();
    const res = await createEntry({
      id,
      raw: "Sprint planning",
      entryDate: todayInZone("Asia/Kolkata"),
    });
    expect(res.ok && res.data.id).toBe(id);
  });

  it("lets you log yesterday's work but not tomorrow's", async () => {
    const today = todayInZone("Asia/Kolkata");
    const [y, m, d] = today.split("-").map(Number) as [number, number, number];
    const shift = (n: number) => new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
    expect((await createEntry({ raw: "Yesterday's work", entryDate: shift(-1) })).ok).toBe(true);
    expect(await createEntry({ raw: "Future work", entryDate: shift(1) })).toEqual({
      ok: false,
      error: "You can't log work for a future day.",
    });
  });

  it("files an entry without a date under today in the user's zone", async () => {
    const res = await createEntry({ raw: "Logged from a tab left open overnight" });
    expect(res.ok && res.data.entryDate).toBe(todayInZone("Asia/Kolkata"));
  });

  it("rejects empty, blocker-only and over-long lines", async () => {
    const date = todayInZone("Asia/Kolkata");
    expect((await createEntry({ raw: "   ", entryDate: date })).ok).toBe(false);
    expect(await createEntry({ raw: "!blocker", entryDate: date })).toEqual({
      ok: false,
      error: "Add a few words besides !blocker.",
    });
    expect((await createEntry({ raw: "x".repeat(501), entryDate: date })).ok).toBe(false);
    expect((await createEntry({ raw: "ok", entryDate: "not-a-date" })).ok).toBe(false);
  });

  it("updates, deletes and restores with the original id and timestamp", async () => {
    const date = todayInZone("Asia/Kolkata");
    const created = await createEntry({ raw: "Fixed bug", entryDate: date });
    if (!created.ok) throw new Error(created.error);

    const updated = await updateEntry({
      id: created.data.id,
      raw: "Fixed pagination bug !blocker",
    });
    expect(updated.ok && updated.data).toMatchObject({
      text: "Fixed pagination bug",
      isBlocker: true,
    });

    const deleted = await deleteEntry({ id: created.data.id });
    if (!deleted.ok) throw new Error(deleted.error);
    expect(await listEntriesForDay(currentUser, date)).toHaveLength(0);

    const restored = await restoreEntry(deleted.data);
    expect(restored.ok && restored.data).toMatchObject({
      id: created.data.id,
      createdAt: created.data.createdAt,
    });
    expect(await listEntriesForDay(currentUser, date)).toHaveLength(1);
  });

  it("can't touch another user's entry", async () => {
    const created = await createEntry({ raw: "Mine", entryDate: todayInZone("Asia/Kolkata") });
    if (!created.ok) throw new Error(created.error);
    currentUser = (await createUser()).id;
    expect(await updateEntry({ id: created.data.id, raw: "Yours now" })).toEqual({
      ok: false,
      error: "That entry no longer exists.",
    });
    expect(await deleteEntry({ id: created.data.id })).toEqual({
      ok: false,
      error: "That entry no longer exists.",
    });
  });
});

describe("resolving blockers", () => {
  it("resolves and reopens a blocker, and keeps the resolution through delete and undo", async () => {
    const created = await createEntry({ raw: "Waiting on DB creds !blocker" });
    if (!created.ok) throw new Error(created.error);
    const resolved = await resolveBlocker({ id: created.data.id, resolved: true });
    expect(resolved.ok && resolved.data.resolvedAt).toEqual(expect.any(String));

    const deleted = await deleteEntry({ id: created.data.id });
    if (!deleted.ok) throw new Error(deleted.error);
    const restored = await restoreEntry(deleted.data);
    expect(restored.ok && restored.data.resolvedAt).toBe(deleted.data.resolvedAt);

    const reopened = await resolveBlocker({ id: created.data.id, resolved: false });
    expect(reopened.ok && reopened.data.resolvedAt).toBeNull();
  });

  it("refuses plain lines and other people's blockers", async () => {
    const plain = await createEntry({ raw: "Shipped export" });
    if (!plain.ok) throw new Error(plain.error);
    expect(await resolveBlocker({ id: plain.data.id, resolved: true })).toEqual({
      ok: false,
      error: "That blocker no longer exists.",
    });
    const mine = await createEntry({ raw: "Mine !blocker" });
    if (!mine.ok) throw new Error(mine.error);
    currentUser = (await createUser()).id;
    expect((await resolveBlocker({ id: mine.data.id, resolved: true })).ok).toBe(false);
  });
});

describe("settings actions", () => {
  it("validates and saves preferences", async () => {
    const bad = await saveSettings({
      timezone: "Mars/Olympus",
      reminderEnabled: true,
      reminderTime: "18:00",
      standupFormat: "ytb",
    });
    expect(bad).toEqual({ ok: false, error: "Unknown time zone" });

    const res = await saveSettings({
      timezone: "Europe/London",
      reminderEnabled: true,
      reminderTime: "17:45",
      standupFormat: "paragraph",
      aiSummaries: false,
    });
    expect(res.ok).toBe(true);
    const user = await getUserWithSettings(currentUser);
    expect(user?.timezone).toBe("Europe/London");
    expect(user?.settings).toMatchObject({
      reminderEnabled: true,
      reminderTime: "17:45:00",
      standupFormat: "paragraph",
      aiSummaries: false,
    });

    // A client that predates the AI setting leaves it as it was.
    await saveSettings({
      timezone: "Europe/London",
      reminderEnabled: false,
      reminderTime: "17:45",
      standupFormat: "ytb",
    });
    expect((await getUserWithSettings(currentUser))?.settings.aiSummaries).toBe(false);
  });

  it("closes the reminder for the day, until its time changes or it's switched back on", async () => {
    const prefs = {
      timezone: "Asia/Kolkata",
      reminderEnabled: true,
      reminderTime: "18:00",
      standupFormat: "ytb",
    };
    const closedOn = async () => (await getUserWithSettings(currentUser))?.settings.lastRemindedOn;
    await saveSettings(prefs);
    expect(await dismissReminder()).toEqual({ ok: true, data: null });
    expect(await closedOn()).toBe(todayInZone("Asia/Kolkata"));

    // Other preferences leave it closed.
    await saveSettings({ ...prefs, standupFormat: "bullets" });
    expect(await closedOn()).toBe(todayInZone("Asia/Kolkata"));

    await saveSettings({ ...prefs, reminderTime: "18:30" });
    expect(await closedOn()).toBeNull();

    await dismissReminder();
    await saveSettings({ ...prefs, reminderTime: "18:30", reminderEnabled: false });
    await saveSettings({ ...prefs, reminderTime: "18:30" });
    expect(await closedOn()).toBeNull();
  });

  it("adopts the browser zone only when none is set", async () => {
    await adoptBrowserTimezone("America/Chicago");
    expect((await getUserWithSettings(currentUser))?.timezone).toBe("Asia/Kolkata");

    currentUser = (await createUser({ timezone: null })).id;
    await adoptBrowserTimezone("America/Chicago");
    expect((await getUserWithSettings(currentUser))?.timezone).toBe("America/Chicago");
  });
});
