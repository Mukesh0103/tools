"use client";

import { formatDistanceToNowStrict } from "date-fns";
import { RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDayTitle, formatLongDate, formatShortDate } from "@/lib/dates";
import type { EntryView } from "@/lib/entry-view";
import { firstSyncError, joinProviders, useSync } from "@/lib/integrations/client";
import { PROVIDER_NAMES, type IntegrationStatus } from "@/lib/integrations/types";
import { cn, pluralize } from "@/lib/utils";
import { DayNav, dayHref, useDayRollover } from "./day-nav";
import { EntryInput } from "./entry-input";
import { EntryItem, NowRow, Rail } from "./entry-item";
import { TimezoneHint } from "./timezone-hint";
import { useEntryMutations } from "./use-entry-mutations";

export type DayCount = { date: string; count: number };

export function TodayView({
  date,
  today,
  tz,
  entries,
  integrations = [],
  week = [],
  standupCount = 0,
}: {
  date: string;
  today: string;
  tz: string;
  entries: EntryView[];
  integrations?: IntegrationStatus[];
  /** Entries per day for the last seven days, ending today. */
  week?: DayCount[];
  /** Entries since the last workday, the range a standup covers. */
  standupCount?: number;
}) {
  const { items, freshId, add, update, remove } = useEntryMutations(entries);
  const isToday = date === today;
  const countLabel = isToday
    ? `${pluralize(items.length, "entry", "entries")} today`
    : `${pluralize(items.length, "entry", "entries")} on ${formatShortDate(date)}`;
  // The server counted before this page's own adds and deletes; keep the numbers live.
  const added = items.length - entries.length;

  useDayRollover(tz, today);

  return (
    <div className="flex w-full max-w-[1120px] flex-col gap-10 px-5 pt-12 md:px-10 md:pt-12 lg:flex-row lg:items-start xl:px-14">
      <div className="flex min-w-0 grow flex-col gap-7">
        <TimezoneHint savedTz={tz} />

        <header className="flex items-end justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="eyebrow">{formatLongDate(date)}</span>
            <h1 className="font-display text-[40px] leading-none font-semibold tracking-[-0.03em] md:text-[52px]">
              {formatDayTitle(date, today)}
            </h1>
          </div>
          <DayNav date={date} today={today} />
        </header>

        <div className="fixed inset-x-0 bottom-[calc(64px+max(env(safe-area-inset-bottom),8px))] z-20 border-t border-border bg-background/75 px-3 py-2.5 backdrop-blur-xl md:static md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
          <EntryInput
            key={date}
            // On Today the server picks the day, so a tab left open past midnight logs to the new day.
            onSubmit={(raw) => add(raw, date, { pinDate: !isToday })}
            placeholder={
              isToday ? "What did you work on?" : `What did you work on ${formatShortDate(date)}?`
            }
            footer={
              <>
                <BlockerChip />
                <span className="hidden text-xs text-muted-foreground md:inline">
                  flags a blocker
                </span>
                <span className="ml-auto hidden font-mono text-[11px] text-muted-foreground md:inline">
                  {isToday ? "Logs to today" : `Logs to ${formatShortDate(date)}`}
                </span>
              </>
            }
          />
        </div>

        <section aria-labelledby="entries-heading" className="flex flex-col gap-1.5 max-md:gap-0">
          <div className="flex items-center justify-between pb-1 md:pr-1 md:pl-3">
            <h2 id="entries-heading" className="text-[13px] font-semibold text-subtle-foreground">
              {countLabel}
            </h2>
            <div className="flex items-center gap-1.5">
              {integrations.length > 0 ? (
                <SyncButton date={date} isToday={isToday} integrations={integrations} />
              ) : null}
              <Link
                href="/generate?type=standup"
                className="text-[13px] font-medium text-link hover:text-link-hover max-md:py-3"
              >
                <span className="md:hidden">Standup →</span>
                <span className="hidden md:inline">Generate standup →</span>
              </Link>
            </div>
          </div>

          {items.length === 0 ? (
            <EmptyDay isToday={isToday} connected={integrations.length > 0} />
          ) : (
            <Rail>
              {isToday ? <NowRow /> : null}
              {items.map((entry) => (
                <EntryItem
                  key={entry.id}
                  entry={entry}
                  fresh={entry.id === freshId}
                  onUpdate={update}
                  onDelete={remove}
                />
              ))}
            </Rail>
          )}
        </section>

        <div className="h-44 md:hidden" aria-hidden />
      </div>

      <aside
        aria-label="Day at a glance"
        className="hidden w-[320px] shrink-0 flex-col gap-4 pt-1.5 lg:flex"
      >
        <DayGlance items={items} />
        {week.length > 0 ? (
          <WeekBars week={week} date={date} today={today} liveCount={items.length} />
        ) : null}
        {isToday ? <StandupCard count={standupCount + added} /> : null}
        {integrations.length > 0 ? <SyncStatus integrations={integrations} /> : null}
      </aside>
    </div>
  );
}

function DayGlance({ items }: { items: EntryView[] }) {
  const blockers = items.filter((e) => e.isBlocker).length;
  const imported = items.filter((e) => e.source !== "manual").length;
  const tile = "flex flex-col-reverse justify-end gap-0.5 rounded-xl p-3";
  const figure = "font-display text-[28px] leading-[1.1] font-semibold";
  return (
    <div className="flex flex-col gap-3.5 rounded-2xl glass p-[18px]">
      <span className="eyebrow">Day at a glance</span>
      <dl className="grid grid-cols-3 gap-2">
        <div className={cn(tile, "bg-hover")}>
          <dt className="text-xs text-muted-foreground">
            {items.length === 1 ? "Entry" : "Entries"}
          </dt>
          <dd className={figure}>{items.length}</dd>
        </div>
        <div className={cn(tile, blockers > 0 ? "bg-blocker-soft" : "bg-hover")}>
          <dt
            className={cn(
              "text-xs",
              blockers > 0 ? "text-blocker-soft-foreground" : "text-muted-foreground",
            )}
          >
            {blockers === 1 ? "Blocker" : "Blockers"}
          </dt>
          <dd className={cn(figure, blockers > 0 && "text-blocker-soft-foreground")}>{blockers}</dd>
        </div>
        <div className={cn(tile, "bg-hover")}>
          <dt className="text-xs text-muted-foreground">Imported</dt>
          <dd className={figure}>{imported}</dd>
        </div>
      </dl>
    </div>
  );
}

function narrowWeekday(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "narrow",
    timeZone: "UTC",
  });
}

/** One bar per day for the last week. Each bar opens that day. */
function WeekBars({
  week,
  date,
  today,
  liveCount,
}: {
  week: DayCount[];
  date: string;
  today: string;
  liveCount: number;
}) {
  const days = week.map((d) => (d.date === date ? { ...d, count: liveCount } : d));
  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((sum, d) => sum + d.count, 0);
  return (
    <div className="flex flex-col gap-3.5 rounded-2xl glass p-[18px]">
      <div className="flex items-baseline justify-between">
        <span className="eyebrow">Last 7 days</span>
        <span className="font-mono text-[11px] text-muted-foreground">
          {pluralize(total, "line")}
        </span>
      </div>
      <nav aria-label="Last 7 days" className="grid h-24 grid-cols-7 items-end gap-2">
        {days.map((d) => {
          const on = d.date === date;
          const label = `${d.date === today ? "Today" : formatShortDate(d.date)}, ${
            d.count === 0 ? "no entries" : pluralize(d.count, "entry", "entries")
          }`;
          return (
            <Link
              key={d.date}
              href={dayHref(d.date, today)}
              aria-label={label}
              title={label}
              aria-current={on ? "date" : undefined}
              className={cn(
                "group flex h-full flex-col items-center justify-end gap-2 font-mono text-[10px] text-muted-foreground",
                on && "font-medium text-link",
              )}
            >
              <span
                className={cn(
                  "w-full rounded-md bg-border-strong transition-colors group-hover:bg-muted-foreground",
                  on && "bg-primary shadow-glow group-hover:bg-primary-hover",
                )}
                style={{ height: d.count === 0 ? 4 : 8 + (d.count / max) * 56 }}
              />
              <span aria-hidden>{narrowWeekday(d.date)}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function StandupCard({ count }: { count: number }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-hover p-[18px] backdrop-blur-xl backdrop-saturate-150">
      <span className="font-display text-xl font-semibold tracking-[-0.02em]">
        {count > 0 ? "Your standup is ready to write" : "Nothing to report yet"}
      </span>
      <span className="text-[13px] leading-normal text-subtle-foreground">
        {count > 0
          ? `${pluralize(count, "line")} since your last workday. Turn them into an update you can paste into Slack.`
          : "Log a few lines and Worklog will write your standup for you."}
      </span>
      {count > 0 ? (
        <Button asChild variant="primary" size="md" className="h-10">
          <Link href="/generate?type=standup&auto=1">
            <Sparkles className="size-4" strokeWidth={2} aria-hidden />
            Draft it now
          </Link>
        </Button>
      ) : null}
    </div>
  );
}

function SyncStatus({ integrations }: { integrations: IntegrationStatus[] }) {
  return (
    <ul className="flex flex-col gap-2 px-1.5">
      {integrations.map((i) => (
        <li key={i.provider} className="flex items-center gap-2 text-xs text-muted-foreground">
          <span
            aria-hidden
            className={cn("size-1.5 rounded-full", i.lastError ? "bg-blocker" : "bg-pr-open")}
          />
          {PROVIDER_NAMES[i.provider]} ·{" "}
          {i.lastError
            ? "sync failed"
            : i.lastSyncedAt
              ? `synced ${formatDistanceToNowStrict(new Date(i.lastSyncedAt), { addSuffix: true })}`
              : "not synced yet"}
        </li>
      ))}
    </ul>
  );
}

/**
 * Imports GitHub and Jira activity. Opening Today syncs the standup range on its
 * own (at most every 10 minutes). The button forces a sync of the day on screen.
 */
function SyncButton({
  date,
  isToday,
  integrations,
}: {
  date: string;
  isToday: boolean;
  integrations: IntegrationStatus[];
}) {
  const { sync, syncing } = useSync();
  const [error, setError] = useState(
    () =>
      integrations
        .map((i) => i.lastError && `${PROVIDER_NAMES[i.provider]}: ${i.lastError}`)
        .find(Boolean) ?? null,
  );
  const started = useRef(false);
  const names = joinProviders(integrations.map((i) => i.provider));

  useEffect(() => {
    if (!isToday || started.current) return;
    started.current = true;
    void sync({}, { quiet: true }).then((result) => {
      if (result) setError(firstSyncError(result));
    });
  }, [isToday, sync]);

  async function run() {
    const result = await sync(
      isToday ? { force: true } : { range: { start: date, end: date }, force: true },
    );
    if (result) setError(firstSyncError(result));
  }

  return (
    <Button
      variant="icon"
      size="icon"
      onClick={() => void run()}
      disabled={syncing}
      aria-label={syncing ? `Syncing ${names}` : `Sync ${names}`}
      title={error ?? `Import your ${names} activity for this day`}
      className="relative max-md:size-11"
    >
      <RefreshCw className={cn("size-4", syncing && "animate-spin")} strokeWidth={1.75} />
      {error && !syncing ? (
        <span
          className="absolute top-1 right-1 size-1.5 rounded-full bg-blocker max-md:top-2.5 max-md:right-2.5"
          aria-hidden
        />
      ) : null}
    </Button>
  );
}

function BlockerChip() {
  function insert() {
    const input = document.getElementById("entry-input") as HTMLInputElement | null;
    if (!input) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    const next = `${input.value.replace(/\s*$/, "")}${input.value.trim() ? " " : ""}!blocker `;
    setter?.call(input, next);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  }
  return (
    <button
      type="button"
      onClick={insert}
      className="h-8 rounded-full border border-blocker-border bg-blocker-soft px-3 font-mono text-xs whitespace-nowrap text-blocker-soft-foreground transition-colors hover:border-blocker md:h-7"
    >
      !blocker
    </button>
  );
}

function EmptyDay({ isToday, connected }: { isToday: boolean; connected: boolean }) {
  if (!isToday) {
    return (
      <p className="px-3 py-6 text-sm text-muted-foreground max-md:px-0">
        Nothing logged for this day.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-dashed border-border-strong bg-surface p-5 backdrop-blur-xl backdrop-saturate-150">
      <span className="font-display text-lg font-semibold">Log your first line</span>
      <span className="text-[13px] leading-normal text-subtle-foreground">
        One line per task is enough. Here’s what an entry looks like:
      </span>
      <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-border-strong px-3 py-2 text-sm text-subtle-foreground">
        <span className="w-[38px] shrink-0 font-mono text-[11px] text-muted-foreground">09:30</span>
        <span>Reviewed checkout PR</span>
        <span className="ml-auto text-[11px] text-muted-foreground">Example</span>
      </div>
      <span className="text-[13px] leading-normal text-subtle-foreground">
        {connected ? (
          "Pull requests and issue moves show up here on their own as you work."
        ) : (
          <>
            Or{" "}
            <Link href="/settings" className="font-medium text-link hover:text-link-hover">
              connect GitHub or Jira
            </Link>{" "}
            and let your pull requests and tickets fill this in.
          </>
        )}
      </span>
    </div>
  );
}
