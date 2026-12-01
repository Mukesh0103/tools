import { and, asc, count, desc, eq, gte, ilike, isNull, lt, lte, or } from "drizzle-orm";
import type { DateRange, ISODate } from "@/lib/dates";
import { getDb } from "../client";
import { entries, type Entry, type NewEntry } from "../schema";

const newestFirst = [desc(entries.entryDate), desc(entries.createdAt)] as const;

export async function listEntriesForDay(userId: string, date: ISODate): Promise<Entry[]> {
  return getDb()
    .select()
    .from(entries)
    .where(and(eq(entries.userId, userId), eq(entries.entryDate, date)))
    .orderBy(desc(entries.createdAt));
}

/** Oldest first, which is the order prompts read best in. */
export async function listEntriesInRange(userId: string, range: DateRange): Promise<Entry[]> {
  return getDb()
    .select()
    .from(entries)
    .where(
      and(
        eq(entries.userId, userId),
        gte(entries.entryDate, range.start),
        lte(entries.entryDate, range.end),
      ),
    )
    .orderBy(asc(entries.entryDate), asc(entries.createdAt));
}

export async function countEntriesInRange(userId: string, range: DateRange): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(entries)
    .where(
      and(
        eq(entries.userId, userId),
        gte(entries.entryDate, range.start),
        lte(entries.entryDate, range.end),
      ),
    );
  return row?.n ?? 0;
}

/** How many entries each day in the range holds. Days with none are left out. */
export async function countEntriesByDay(
  userId: string,
  range: DateRange,
): Promise<Record<ISODate, number>> {
  const rows = await getDb()
    .select({ date: entries.entryDate, n: count() })
    .from(entries)
    .where(
      and(
        eq(entries.userId, userId),
        gte(entries.entryDate, range.start),
        lte(entries.entryDate, range.end),
      ),
    )
    .groupBy(entries.entryDate);
  return Object.fromEntries(rows.map((r) => [r.date, r.n]));
}

export async function hasEntriesOn(userId: string, date: ISODate): Promise<boolean> {
  return (await countEntriesInRange(userId, { start: date, end: date })) > 0;
}

export type TimelineFilter = {
  q?: string;
  blockersOnly?: boolean;
  before?: ISODate;
  limit?: number;
};

export const TIMELINE_PAGE_SIZE = 100;

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function listTimeline(
  userId: string,
  filter: TimelineFilter = {},
): Promise<{ entries: Entry[]; hasMore: boolean }> {
  const limit = filter.limit ?? TIMELINE_PAGE_SIZE;
  const conditions = [eq(entries.userId, userId)];
  if (filter.q?.trim()) conditions.push(ilike(entries.text, `%${escapeLike(filter.q.trim())}%`));
  if (filter.blockersOnly) conditions.push(eq(entries.isBlocker, true));
  if (filter.before) conditions.push(lt(entries.entryDate, filter.before));

  const rows = await getDb()
    .select()
    .from(entries)
    .where(and(...conditions))
    .orderBy(...newestFirst)
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  let page = hasMore ? rows.slice(0, limit) : rows;
  // Never cut a day in half: if there's more, drop the last partial day so "Show older" starts cleanly.
  if (hasMore && page.length > 0) {
    const lastDay = page.at(-1)!.entryDate;
    const trimmed = page.filter((e) => e.entryDate !== lastDay);
    if (trimmed.length > 0) page = trimmed;
  }
  return { entries: page, hasMore };
}

export async function insertEntry(values: NewEntry & { userId: string }): Promise<Entry> {
  const [row] = await getDb().insert(entries).values(values).returning();
  return row!;
}

export async function updateEntry(
  userId: string,
  id: string,
  values: Pick<Entry, "text" | "isBlocker">,
): Promise<Entry | undefined> {
  const [row] = await getDb()
    .update(entries)
    // A line that stops being a blocker has nothing left to resolve.
    .set({ ...values, ...(values.isBlocker ? {} : { resolvedAt: null }), updatedAt: new Date() })
    .where(and(eq(entries.id, id), eq(entries.userId, userId)))
    .returning();
  return row;
}

export async function deleteEntry(userId: string, id: string): Promise<Entry | undefined> {
  const [row] = await getDb()
    .delete(entries)
    .where(and(eq(entries.id, id), eq(entries.userId, userId)))
    .returning();
  return row;
}

/** Blockers nobody has resolved yet, oldest first. `before` leaves out that day and later. */
export async function listOpenBlockers(
  userId: string,
  opts: { before?: ISODate; limit?: number } = {},
): Promise<Entry[]> {
  return getDb()
    .select()
    .from(entries)
    .where(
      and(
        eq(entries.userId, userId),
        eq(entries.isBlocker, true),
        isNull(entries.resolvedAt),
        opts.before ? lt(entries.entryDate, opts.before) : undefined,
      ),
    )
    .orderBy(asc(entries.entryDate), asc(entries.createdAt))
    .limit(opts.limit ?? 50);
}

/**
 * Blockers logged before `range` that a standup for it still has to mention: the
 * ones still open, and the ones resolved since `since` (the range's first instant).
 */
export async function listCarriedBlockers(
  userId: string,
  range: DateRange,
  since: Date,
): Promise<Entry[]> {
  return getDb()
    .select()
    .from(entries)
    .where(
      and(
        eq(entries.userId, userId),
        eq(entries.isBlocker, true),
        lt(entries.entryDate, range.start),
        or(isNull(entries.resolvedAt), gte(entries.resolvedAt, since)),
      ),
    )
    .orderBy(asc(entries.entryDate), asc(entries.createdAt))
    .limit(50);
}

/** Marks a blocker resolved (a date) or open again (null). Entries that aren't blockers are left alone. */
export async function setBlockerResolved(
  userId: string,
  id: string,
  resolvedAt: Date | null,
): Promise<Entry | undefined> {
  const [row] = await getDb()
    .update(entries)
    .set({ resolvedAt, updatedAt: new Date() })
    .where(and(eq(entries.id, id), eq(entries.userId, userId), eq(entries.isBlocker, true)))
    .returning();
  return row;
}

export async function listAllEntries(userId: string): Promise<Entry[]> {
  return getDb()
    .select()
    .from(entries)
    .where(eq(entries.userId, userId))
    .orderBy(asc(entries.entryDate), asc(entries.createdAt));
}
