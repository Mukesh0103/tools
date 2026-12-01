import { CircleAlert, CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export function BlockerBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-blocker-border bg-blocker-soft px-2 text-xs leading-5 font-medium text-blocker-soft-foreground",
        className,
      )}
    >
      <CircleAlert className="size-3" strokeWidth={2.25} aria-hidden />
      Blocker
    </span>
  );
}

/** A blocker that has been resolved. Quieter than an open one: it no longer needs attention. */
export function ResolvedBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-border-strong px-2 text-xs leading-5 font-medium text-subtle-foreground",
        className,
      )}
    >
      <CircleCheck className="size-3" strokeWidth={2.25} aria-hidden />
      Resolved
    </span>
  );
}
