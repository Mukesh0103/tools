"use client";

import { CircleCheck } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { daysBetween, formatShortDate } from "@/lib/dates";
import type { EntryView } from "@/lib/entry-view";
import { pluralize } from "@/lib/utils";
import { toggleBlocker } from "./use-entry-mutations";

function age(since: string, today: string) {
  const days = daysBetween(since, today);
  return days === 1 ? "since yesterday" : `${formatShortDate(since)} · ${pluralize(days, "day")}`;
}

/**
 * Blockers from earlier days that nobody has resolved. They stay here, and in
 * every standup, until they're marked resolved.
 */
export function OpenBlockers({ blockers, today }: { blockers: EntryView[]; today: string }) {
  const [items, drop] = useOptimistic(blockers, (state, id: string) =>
    state.filter((e) => e.id !== id),
  );
  const [, startTransition] = useTransition();

  if (items.length === 0) return null;

  function resolve(entry: EntryView) {
    startTransition(async () => {
      drop(entry.id);
      const res = await toggleBlocker(entry, true);
      if (!res.ok) toast.error(res.error);
    });
  }

  return (
    <section
      aria-labelledby="open-blockers-heading"
      className="flex flex-col gap-1 rounded-2xl border border-blocker-border bg-surface p-2 backdrop-blur-xl backdrop-saturate-150"
    >
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 px-2.5 pt-1.5 pb-1">
        <h2
          id="open-blockers-heading"
          className="flex items-center gap-2 text-[13px] font-semibold text-blocker-soft-foreground"
        >
          <span
            aria-hidden
            className="size-[7px] rounded-full bg-blocker shadow-[0_0_0_3px_var(--blocker-soft)]"
          />
          {items.length === 1 ? "1 open blocker" : `${items.length} open blockers`}
        </h2>
        <span className="text-xs text-muted-foreground">
          In your standup until you resolve {items.length === 1 ? "it" : "them"}
        </span>
      </div>
      <ul className="flex flex-col">
        {items.map((e) => (
          <li
            key={e.id}
            className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-hover"
          >
            <div className="flex min-w-0 grow flex-col gap-0.5">
              <span className="text-[15px] leading-snug break-words">{e.text}</span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {age(e.entryDate, today)}
              </span>
            </div>
            <Button size="sm" onClick={() => resolve(e)} className="max-md:h-11">
              <CircleCheck className="size-[15px]" strokeWidth={1.75} aria-hidden />
              Resolve<span className="sr-only">: {e.text}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
