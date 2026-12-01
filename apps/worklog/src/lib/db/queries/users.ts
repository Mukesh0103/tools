import { and, eq, isNull, ne, or } from "drizzle-orm";
import { getDb } from "../client";
import { accounts, settings, users, type Settings, type User } from "../schema";

export type UserWithSettings = User & { settings: Settings };

const defaults = (userId: string): Settings => ({
  userId,
  reminderTime: "18:00:00",
  reminderEnabled: false,
  lastRemindedOn: null,
  standupFormat: "ytb",
  aiSummaries: true,
  autoStandupEnabled: false,
  autoStandupTime: "09:00:00",
  lastAutoStandupOn: null,
  slackWebhook: null,
  slackLastError: null,
});

export async function getUserWithSettings(userId: string): Promise<UserWithSettings | undefined> {
  const [row] = await getDb()
    .select({ user: users, settings })
    .from(users)
    .leftJoin(settings, eq(settings.userId, users.id))
    .where(eq(users.id, userId));
  if (!row) return undefined;
  return { ...row.user, settings: row.settings ?? defaults(userId) };
}

export async function updateUserTimezone(userId: string, timezone: string): Promise<void> {
  await getDb().update(users).set({ timezone }).where(eq(users.id, userId));
}

export async function upsertSettings(
  userId: string,
  values: Partial<Omit<Settings, "userId">>,
): Promise<Settings> {
  const [row] = await getDb()
    .insert(settings)
    .values({ ...defaults(userId), ...values, userId })
    .onConflictDoUpdate({ target: settings.userId, set: values })
    .returning();
  return row!;
}

/** Cascades to entries, generations, settings, integrations and auth rows. */
export async function deleteUser(userId: string): Promise<void> {
  await getDb().delete(users).where(eq(users.id, userId));
}

export async function findOrCreateUserByEmail(email: string, name?: string): Promise<User> {
  const db = getDb();
  const [existing] = await db.select().from(users).where(eq(users.email, email));
  if (existing) return existing;
  const [created] = await db
    .insert(users)
    .values({ email, name: name ?? email.split("@")[0], emailVerified: new Date() })
    .returning();
  return created!;
}

export async function listLinkedProviders(userId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ provider: accounts.provider })
    .from(accounts)
    .where(eq(accounts.userId, userId));
  return rows.map((r) => r.provider);
}

/** Everyone with the morning auto-standup switched on, for the hourly job. */
export async function listAutoStandupUsers(): Promise<UserWithSettings[]> {
  const rows = await getDb()
    .select({ user: users, settings })
    .from(settings)
    .innerJoin(users, eq(users.id, settings.userId))
    .where(eq(settings.autoStandupEnabled, true));
  return rows.map((r) => ({ ...r.user, settings: r.settings }));
}

/**
 * Records that today's auto-standup is being written. Returns false when it
 * already ran today, so two runs racing (the hourly job and opening Today) write it once.
 */
export async function claimAutoStandup(userId: string, today: string): Promise<boolean> {
  const rows = await getDb()
    .update(settings)
    .set({ lastAutoStandupOn: today })
    .where(
      and(
        eq(settings.userId, userId),
        or(isNull(settings.lastAutoStandupOn), ne(settings.lastAutoStandupOn, today)),
      ),
    )
    .returning({ userId: settings.userId });
  return rows.length > 0;
}

/** Hands a claimed day back, when there turned out to be nothing to write. */
export async function releaseAutoStandup(userId: string, today: string): Promise<void> {
  await getDb()
    .update(settings)
    .set({ lastAutoStandupOn: null })
    .where(and(eq(settings.userId, userId), eq(settings.lastAutoStandupOn, today)));
}
