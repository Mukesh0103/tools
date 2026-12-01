"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { groupByDay, type EntryView } from "@/lib/entry-view";
import { cn } from "@/lib/utils";
import { DayGroup } from "./day-group";
import { EntryListSkeleton } from "./entry-list-skeleton";
import { useEntryMutations } from "./use-entry-mutations";

export type TimelineFilters = { q: string; blockers: boolean; more: number };

export function TimelineView({
  entries,
  today,
  filters,
  hasMore,
  autoFocusSearch,
}: {
  entries: EntryView[];
  today: string;
  filters: TimelineFilters;
  hasMore: boolean;
  autoFocusSearch: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(filters.q);
  const searchRef = useRef<HTMLInputElement>(null);
  const { items, update, remove, resolve } = useEntryMutations(entries);
  const groups = groupByDay(items);
  const filtered = Boolean(filters.q || filters.blockers);

  useEffect(() => {
    if (autoFocusSearch) searchRef.current?.focus();
  }, [autoFocusSearch]);

  function navigate(next: Partial<Record<"q" | "blockers" | "more" | "focus", string | null>>) {
    const sp = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value) sp.set(key, value);
      else sp.delete(key);
    }
    if (!("more" in next)) sp.delete("more");
    sp.delete("focus");
    const qs = sp.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  useEffect(() => {
    if (query === filters.q) return;
    const t = window.setTimeout(() => navigate({ q: query.trim() || null }), 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const chip =
    "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors border-border-strong bg-surface text-subtle-foreground backdrop-blur-xl hover:text-foreground";
  const chipOn =
    "border-foreground bg-foreground text-background hover:border-foreground hover:text-background";

  return (
    <div className="flex w-full max-w-[800px] flex-col gap-6 px-5 pt-12 md:px-10">
      <header className="flex flex-col gap-4 md:gap-[18px]">
        <div className="flex flex-col gap-1.5">
          <span className="eyebrow">Every line you’ve logged</span>
          <h1 className="font-display text-[40px] leading-none font-semibold tracking-[-0.03em] md:text-[52px]">
            Timeline
          </h1>
        </div>
        <div className="flex h-12 items-center gap-3 rounded-2xl glass pr-2.5 pl-4 shadow-lift focus-within:border-primary-soft-border focus-within:shadow-[0_0_0_4px_var(--primary-ring),var(--lift)] md:h-[52px]">
          <Search
            className="size-[18px] shrink-0 text-muted-foreground"
            strokeWidth={1.75}
            aria-hidden
          />
          <label htmlFor="timeline-search" className="sr-only">
            Search entries
          </label>
          <input
            ref={searchRef}
            id="timeline-search"
            type="search"
            placeholder="Search entries"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (query) setQuery("");
                else e.currentTarget.blur();
              }
            }}
            className="h-full min-w-0 grow bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
          />
          <kbd className="kbd max-md:hidden">/</kbd>
        </div>
        <div
          role="group"
          aria-label="Filter entries"
          className="-mr-5 flex gap-2 overflow-x-auto pr-5 md:mr-0 md:flex-wrap md:pr-0"
        >
          <button
            type="button"
            aria-pressed={!filters.blockers}
            className={cn(chip, !filters.blockers && chipOn)}
            onClick={() => navigate({ blockers: null })}
          >
            All
          </button>
          <button
            type="button"
            aria-pressed={filters.blockers}
            className={cn(chip, "text-blocker-soft-foreground", filters.blockers && chipOn)}
            onClick={() => navigate({ blockers: filters.blockers ? null : "1" })}
          >
            <span aria-hidden className="size-[7px] rounded-full bg-blocker" />
            Blockers only
          </button>
        </div>
      </header>

      {pending ? (
        <EntryListSkeleton groups={2} />
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-2xl glass p-5">
          <span className="font-display text-lg font-semibold">
            {filtered ? "No entries match" : "Nothing logged yet"}
          </span>
          <span className="text-[13px] text-subtle-foreground">
            {filtered
              ? "Try a different search or filter."
              : "Entries you log on Today show up here, grouped by day."}
          </span>
          {!filtered ? (
            <Link href="/today" className="text-[13px] font-medium text-link hover:text-link-hover">
              Log an entry →
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-6 pb-10">
          {groups.map((g) => (
            <DayGroup
              key={g.date}
              date={g.date}
              today={today}
              entries={g.entries}
              onUpdate={update}
              onDelete={remove}
              onResolve={resolve}
            />
          ))}
          {hasMore ? (
            <button
              type="button"
              onClick={() => navigate({ more: String(filters.more + 1) })}
              className="self-center rounded-[10px] border border-border-strong bg-surface px-4 py-2 text-[13px] font-medium backdrop-blur-xl hover:bg-hover"
            >
              Show older entries
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
