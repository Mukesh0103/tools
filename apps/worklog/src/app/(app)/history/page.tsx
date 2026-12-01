import type { Metadata } from "next";
import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { outputPreview } from "@/lib/generate/output";
import { requireUserId } from "@/lib/auth";
import { formatRangeLabel, resolveTimeZone } from "@/lib/dates";
import { listGenerations } from "@/lib/db/queries/generations";
import { getUserWithSettings } from "@/lib/db/queries/users";
import type { GenerationType } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "History" };

const FILTERS: { value: GenerationType | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "standup", label: "Standup" },
  { value: "weekly", label: "Weekly" },
  { value: "appraisal", label: "Appraisal" },
];

const TYPE_STYLE: Record<GenerationType, string> = {
  standup: "bg-primary text-primary-foreground",
  weekly: "text-foreground shadow-[inset_0_0_0_1px_var(--border-strong)]",
  appraisal: "bg-foreground text-background",
};

const TYPE_LABEL: Record<GenerationType, string> = {
  standup: "Standup",
  weekly: "Weekly",
  appraisal: "Appraisal",
};

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const userId = await requireUserId();
  const [user, params] = await Promise.all([getUserWithSettings(userId), searchParams]);
  const tz = resolveTimeZone(user?.timezone);
  const filter = FILTERS.some((f) => f.value === params.type)
    ? (params.type as GenerationType | "all")
    : "all";
  const rows = await listGenerations(userId, filter === "all" ? undefined : filter);

  return (
    <div className="flex w-full max-w-[1120px] flex-col gap-6 px-5 pt-12 pb-10 md:px-10 xl:px-14">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="eyebrow">Everything you’ve generated</span>
          <h1 className="font-display text-[40px] leading-none font-semibold tracking-[-0.03em] md:text-[52px]">
            History
          </h1>
        </div>
        <nav
          aria-label="Filter by type"
          className="flex gap-0.5 rounded-xl border border-border bg-hover p-[3px]"
        >
          {FILTERS.map((f) => {
            const on = f.value === filter;
            return (
              <Link
                key={f.value}
                href={f.value === "all" ? "/history" : `/history?type=${f.value}`}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex h-8 items-center rounded-[9px] px-3.5 text-[13px] font-medium text-subtle-foreground hover:text-foreground",
                  on &&
                    "bg-surface-solid text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.12),0_0_0_1px_var(--border-strong)]",
                )}
              >
                {f.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {rows.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-2xl glass p-5">
          <span className="font-display text-lg font-semibold">No saved outputs yet</span>
          <span className="text-[13px] text-subtle-foreground">
            Every standup, weekly summary and appraisal you generate is kept here.
          </span>
          <Link
            href="/generate"
            className="text-[13px] font-medium text-link hover:text-link-hover"
          >
            Generate one →
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
          {rows.map((g) => (
            <li key={g.id}>
              <Link
                href={`/generate?from=${g.id}`}
                className="flex h-full min-h-[168px] flex-col gap-3 rounded-2xl glass p-[18px] transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-lift"
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex h-[22px] items-center rounded-full px-2.5 font-mono text-[11px] font-semibold tracking-[0.04em] uppercase",
                        TYPE_STYLE[g.type],
                      )}
                    >
                      {TYPE_LABEL[g.type]}
                    </span>
                    {g.auto ? (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        drafted for you
                      </span>
                    ) : null}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {formatInTimeZone(g.createdAt, tz, "dd MMM HH:mm")}
                  </span>
                </span>
                <span className="font-display text-xl font-semibold tracking-[-0.02em]">
                  {formatRangeLabel({ start: g.rangeStart, end: g.rangeEnd })}
                </span>
                <span className="line-clamp-3 text-[13px] leading-relaxed text-subtle-foreground">
                  {outputPreview(g.output, 220)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
