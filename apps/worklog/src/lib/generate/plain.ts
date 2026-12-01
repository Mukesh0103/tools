import {
  daysBetween,
  formatDayMonth,
  formatShortDate,
  todayInZone,
  type DateRange,
  type ISODate,
} from "@/lib/dates";
import type { Entry, GenerationType, StandupFormat } from "@/lib/db/schema";
import { pluralize } from "@/lib/utils";

export type OutputEntry = {
  date: ISODate;
  text: string;
  isBlocker: boolean;
  /** The local day a blocker was resolved. Absent while it's open. */
  resolvedOn?: ISODate | null;
};

/**
 * `entries` is the range, oldest first. A standup may also be given blockers logged
 * before the range (still open, or resolved during it), which it carries forward.
 */
export type OutputInput = { entries: OutputEntry[]; range: DateRange; format: StandupFormat };

export function toOutputEntry(entry: Entry, tz: string): OutputEntry {
  return {
    date: entry.entryDate,
    text: entry.text,
    isBlocker: entry.isBlocker,
    resolvedOn: entry.resolvedAt ? todayInZone(tz, entry.resolvedAt) : null,
  };
}

const bullet = (text: string) => `– ${text}`;

function section(heading: string, lines: string[], empty: string): string {
  return [`**${heading}**`, ...(lines.length ? lines : [bullet(empty)])].join("\n");
}

function standup({ entries, range, format }: OutputInput): string {
  const today = range.end;
  // Still open at the end of the range. Ones carried from earlier days say since when.
  const blockers = entries
    .filter((e) => e.isBlocker && (!e.resolvedOn || e.resolvedOn > today))
    .map((e) =>
      e.date < range.start ? { ...e, text: `${e.text} (since ${formatDayMonth(e.date)})` } : e,
    );
  // A blocker resolved during the range is progress, reported on the day it was resolved.
  const unblocked = entries
    .filter(
      (e) => e.isBlocker && e.resolvedOn && e.resolvedOn >= range.start && e.resolvedOn <= today,
    )
    .map((e) => ({ ...e, date: e.resolvedOn!, isBlocker: false, text: `${e.text} (unblocked)` }));
  const work = [...entries.filter((e) => !e.isBlocker && e.date >= range.start), ...unblocked];
  const earlier = work.filter((e) => e.date !== today);
  const now = work.filter((e) => e.date === today);

  if (format === "bullets") {
    const lines = [
      ...earlier.map((e) => bullet(`Yesterday: ${e.text}`)),
      ...now.map((e) => bullet(`Today: ${e.text}`)),
      ...(blockers.length
        ? blockers.map((e) => bullet(`Blocker: ${e.text}`))
        : [bullet("Blocker: none")]),
    ];
    return lines.join("\n");
  }

  if (format === "paragraph") {
    const join = (list: OutputEntry[]) => list.map((e) => e.text.replace(/[.\s]+$/, "")).join("; ");
    return [
      earlier.length ? `Yesterday: ${join(earlier)}.` : "",
      now.length ? `Today: ${join(now)}.` : "Nothing logged yet today.",
      blockers.length ? `Blocked on: ${join(blockers)}.` : "No blockers.",
    ]
      .filter(Boolean)
      .join(" ");
  }

  return [
    section(
      "Yesterday",
      earlier.map((e) => bullet(e.text)),
      "Nothing logged",
    ),
    section(
      "Today",
      now.map((e) => bullet(e.text)),
      "Nothing logged yet today",
    ),
    section(
      "Blockers",
      blockers.map((e) => bullet(e.text)),
      "None",
    ),
  ].join("\n\n");
}

function unblockedAfter(e: OutputEntry): string {
  if (!e.resolvedOn) return "";
  const days = daysBetween(e.date, e.resolvedOn);
  return days <= 0 ? " (unblocked the same day)" : ` (unblocked after ${pluralize(days, "day")})`;
}

function weekly({ entries }: OutputInput): string {
  const days = new Map<string, OutputEntry[]>();
  for (const e of entries) days.set(e.date, [...(days.get(e.date) ?? []), e]);
  return [...days.entries()]
    .map(([date, list]) =>
      [
        `**${formatShortDate(date)}**`,
        ...list.map((e) => bullet(e.isBlocker ? `Blocked: ${e.text}${unblockedAfter(e)}` : e.text)),
      ].join("\n"),
    )
    .join("\n\n");
}

const COLLAB =
  /\b(pair(ed|ing)?|review(ed|ing)?|demo(ed)?|mentor(ed|ing)?|help(ed|ing)?|with|workshop|interview(ed)?|onboard(ed|ing)?)\b/i;

function appraisal({ entries }: OutputInput): string {
  const done = entries.filter((e) => !e.isBlocker);
  const collab = done.filter((e) => COLLAB.test(e.text));
  const dated = (e: OutputEntry) => bullet(`${e.text} (${formatDayMonth(e.date)})`);
  return [
    section(
      "Accomplishments",
      done.filter((e) => !collab.includes(e)).map(dated),
      "Nothing logged in this period",
    ),
    section("Impact", [], "[Add the outcome: tickets closed, time saved, customers unblocked]"),
    section("Skills", [], "[Add the skills this work shows]"),
    section("Collaboration", collab.map(dated), "[Add work you did with or for others]"),
  ].join("\n\n");
}

export function buildOutput(type: GenerationType, input: OutputInput): string {
  switch (type) {
    case "standup":
      return standup(input);
    case "weekly":
      return weekly(input);
    case "appraisal":
      return appraisal(input);
  }
}
