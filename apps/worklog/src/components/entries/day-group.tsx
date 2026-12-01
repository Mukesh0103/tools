import { formatDayHeading } from "@/lib/dates";
import type { EntryView } from "@/lib/entry-view";
import { pluralize } from "@/lib/utils";
import { EntryItem, Rail, type EntryItemProps } from "./entry-item";

const pill =
  "inline-flex h-[22px] items-center rounded-full bg-hover px-2 font-mono text-[11px] font-medium text-subtle-foreground";

export function DayGroup({
  date,
  today,
  entries,
  freshId,
  onUpdate,
  onDelete,
  onResolve,
}: {
  date: string;
  today: string;
  entries: EntryView[];
  freshId?: string | null;
} & Pick<EntryItemProps, "onUpdate" | "onDelete" | "onResolve">) {
  const headingId = `day-${date}`;
  const [title, ...rest] = formatDayHeading(date, today).split(" · ");
  const blockers = entries.filter((e) => e.isBlocker && !e.resolvedAt).length;
  const github = entries.filter((e) => e.source === "github").length;
  const jira = entries.filter((e) => e.source === "jira").length;
  const confluence = entries.filter((e) => e.source === "confluence").length;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1">
      <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/70 px-0 pt-3.5 pb-3 backdrop-blur-xl md:px-3">
        <h2 id={headingId} className="font-display text-xl font-semibold tracking-[-0.02em]">
          {title}
          {rest.length > 0 ? <span className="sr-only">, {rest.join(" ")}</span> : null}
        </h2>
        {rest.length > 0 ? (
          <span aria-hidden className="font-mono text-xs text-muted-foreground">
            {rest.join(" ")}
          </span>
        ) : null}
        <span className="ml-auto flex flex-wrap justify-end gap-1.5">
          <span className={pill}>{pluralize(entries.length, "entry", "entries")}</span>
          {blockers > 0 ? (
            <span className={`${pill} bg-blocker-soft text-blocker-soft-foreground`}>
              {pluralize(blockers, "open blocker")}
            </span>
          ) : null}
          {github > 0 ? <span className={`${pill} max-sm:hidden`}>{github} GitHub</span> : null}
          {jira > 0 ? <span className={`${pill} max-sm:hidden`}>{jira} Jira</span> : null}
          {confluence > 0 ? (
            <span className={`${pill} max-sm:hidden`}>{confluence} Confluence</span>
          ) : null}
        </span>
      </div>
      <Rail>
        {entries.map((entry) => (
          <EntryItem
            key={entry.id}
            entry={entry}
            fresh={entry.id === freshId}
            onUpdate={onUpdate}
            onDelete={onDelete}
            onResolve={onResolve}
          />
        ))}
      </Rail>
    </section>
  );
}
