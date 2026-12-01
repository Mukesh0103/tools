import type { Metadata } from "next";
import { TodayView } from "@/components/entries/today-view";
import { requireUserId } from "@/lib/auth";
import {
  addDays,
  compareDates,
  isISODate,
  resolveTimeZone,
  standupRange,
  todayInZone,
} from "@/lib/dates";
import { formatInTimeZone } from "date-fns-tz";
import {
  countEntriesByDay,
  countEntriesInRange,
  listEntriesForDay,
  listOpenBlockers,
} from "@/lib/db/queries/entries";
import { latestStandupFor } from "@/lib/db/queries/generations";
import { listIntegrationStatuses } from "@/lib/db/queries/integrations";
import { getUserWithSettings } from "@/lib/db/queries/users";
import { toEntryView } from "@/lib/entry-view";
import { runAutoStandup } from "@/lib/standup";

export const metadata: Metadata = { title: "Today" };

export default async function TodayPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const userId = await requireUserId();
  const [user, params] = await Promise.all([getUserWithSettings(userId), searchParams]);
  const tz = resolveTimeZone(user?.timezone);
  const today = todayInZone(tz);
  const date =
    isISODate(params.date) && compareDates(params.date, today) <= 0 ? params.date : today;

  const isToday = date === today;
  // The hourly job normally writes the morning standup. If Today opens first, write it now.
  if (isToday && user?.settings.autoStandupEnabled) {
    await runAutoStandup(user).catch((error) => console.error("[auto-standup]", error));
  }

  const weekStart = addDays(today, -6);
  const [rows, integrations, perDay, standupCount, openBlockers, standup] = await Promise.all([
    listEntriesForDay(userId, date),
    listIntegrationStatuses(userId),
    countEntriesByDay(userId, { start: weekStart, end: today }),
    countEntriesInRange(userId, standupRange(tz)),
    // Blockers logged today are already in the list; this carries the older ones forward.
    isToday ? listOpenBlockers(userId, { before: today }) : [],
    isToday ? latestStandupFor(userId, today) : undefined,
  ]);
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(weekStart, i);
    return { date: day, count: perDay[day] ?? 0 };
  });

  return (
    <TodayView
      key={date}
      date={date}
      today={today}
      tz={tz}
      entries={rows.map((r) => toEntryView(r, tz))}
      integrations={integrations}
      week={week}
      standupCount={standupCount}
      openBlockers={openBlockers.map((r) => toEntryView(r, tz))}
      standup={
        standup
          ? {
              id: standup.id,
              output: standup.output,
              auto: standup.auto,
              time: formatInTimeZone(standup.createdAt, tz, "HH:mm"),
            }
          : undefined
      }
    />
  );
}
