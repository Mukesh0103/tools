"use client";

import { Check, Copy, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { copyOutput } from "@/components/generate/output-format";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/analytics";
import { outputPreview } from "@/lib/generate/output";
import { cn, pluralize } from "@/lib/utils";

export type TodayStandup = {
  id: string;
  output: string;
  /** Written by the morning auto-standup, not from Generate. */
  auto: boolean;
  /** Local HH:mm it was written. */
  time: string;
};

const CARD =
  "flex flex-col gap-3 rounded-2xl border border-border bg-hover p-[18px] backdrop-blur-xl backdrop-saturate-150";

/**
 * Today's standup. Once one is written (by hand, or by the morning auto-standup)
 * it can be copied from here. Before that, it offers to write one.
 */
export function StandupCard({
  count,
  standup,
  className,
}: {
  /** Lines since the last workday. */
  count: number;
  standup?: TodayStandup;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  if (standup) {
    async function copy() {
      try {
        await copyOutput(standup!.output);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
        toast.success("Standup copied to clipboard");
        track("output_copied", { type: "standup", from: "today" });
      } catch {
        toast.error("Couldn't copy. Open it and copy from there.");
      }
    }
    return (
      <div className={cn(CARD, className)}>
        <span className="eyebrow">
          {standup.auto ? `Drafted for you at ${standup.time}` : `Written at ${standup.time}`}
        </span>
        <span className="font-display text-xl font-semibold tracking-[-0.02em]">
          Your standup is ready
        </span>
        <p className="line-clamp-4 text-[13px] leading-normal text-subtle-foreground">
          {outputPreview(standup.output, 220)}
        </p>
        <div className="flex gap-2">
          <Button variant="primary" size="md" className="h-10 grow" onClick={() => void copy()}>
            {copied ? (
              <Check className="size-4" strokeWidth={2.25} aria-hidden />
            ) : (
              <Copy className="size-4" strokeWidth={2} aria-hidden />
            )}
            {copied ? "Copied" : "Copy standup"}
          </Button>
          <Button asChild size="md" className="h-10">
            <Link href={`/generate?from=${standup.id}`}>Open</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={cn(CARD, className)}>
      <span className="font-display text-xl font-semibold tracking-[-0.02em]">
        {count > 0 ? "Ready to write your standup" : "Nothing to report yet"}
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
