"use client";

import {
  ArrowUpRight,
  Check,
  CircleCheck,
  FileText,
  GitPullRequest,
  Pencil,
  RotateCcw,
  SquareKanban,
  Trash,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BlockerBadge, ResolvedBadge } from "@/components/ui/chips";
import { Button } from "@/components/ui/button";
import type { EntryView } from "@/lib/entry-view";
import { statusParts, type StatusTone } from "@/lib/integrations/status-tone";
import { serializeEntry } from "@/lib/parse-entry";
import { cn } from "@/lib/utils";
import { MAX_ENTRY_LENGTH } from "@/lib/validators";

export type EntryItemProps = {
  entry: EntryView;
  fresh?: boolean;
  onUpdate: (entry: EntryView, raw: string) => Promise<unknown>;
  onDelete: (entry: EntryView) => void;
  /** Resolves (true) or reopens (false) a blocker. Without it, blockers get no resolve button. */
  onResolve?: (entry: EntryView, resolved: boolean) => void;
};

/**
 * Entries hang off a vertical rail. Its line is drawn by `<Rail>`; each row draws
 * its own node, so the node's column and the line's offset must stay in step.
 */
const ROW =
  "relative grid grid-cols-[38px_20px_minmax(0,1fr)] items-start gap-x-2.5 py-3 md:grid-cols-[52px_20px_minmax(0,1fr)_auto] md:gap-x-3 md:rounded-xl md:px-3 md:py-2.5";

export function Rail({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "relative flex flex-col before:absolute before:top-4 before:bottom-4 before:left-[57.5px] before:w-px before:bg-border md:gap-0.5 md:before:left-[85.5px]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** The "now" marker at the head of today's rail: where the next line will land. */
export function NowRow() {
  return (
    <div className={ROW} aria-hidden>
      <span className="font-mono text-xs leading-[22px] text-link">now</span>
      <span className="relative z-10 grid h-[22px] place-items-center">
        <span className="size-[9px] rounded-full bg-primary shadow-[0_0_0_5px_var(--primary-soft),0_0_12px_var(--primary)]" />
      </span>
      <span className="text-[15px] leading-[22px] text-muted-foreground">
        Your next line lands here
      </span>
    </div>
  );
}

export function EntryItem({ entry, fresh, onUpdate, onDelete, onResolve }: EntryItemProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [showSaved, setShowSaved] = useState(Boolean(fresh));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!fresh) {
      setShowSaved(false);
      return;
    }
    setShowSaved(true);
    const t = window.setTimeout(() => setShowSaved(false), 2400);
    return () => window.clearTimeout(t);
  }, [fresh]);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  function startEdit() {
    setDraft(serializeEntry(entry));
    setEditing(true);
  }

  function commit() {
    const next = draft.trim();
    setEditing(false);
    if (next && next !== serializeEntry(entry)) void onUpdate(entry, next);
  }

  if (editing) {
    return (
      <div
        className={cn(
          ROW,
          "rounded-xl glass px-3 py-2 shadow-[0_0_0_1px_var(--primary-soft-border),0_0_0_4px_var(--primary-ring)] md:py-2",
        )}
      >
        <span className="font-mono text-xs leading-7 text-muted-foreground">{entry.time}</span>
        <Node entry={entry} />
        <label htmlFor={`edit-${entry.id}`} className="sr-only">
          Edit entry
        </label>
        <input
          ref={inputRef}
          id={`edit-${entry.id}`}
          value={draft}
          maxLength={MAX_ENTRY_LENGTH}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              commit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              setEditing(false);
            }
          }}
          onBlur={commit}
          className="h-7 min-w-0 bg-transparent text-[15px] outline-none md:col-span-2"
        />
      </div>
    );
  }

  return (
    <div
      tabIndex={-1}
      data-entry-id={entry.id}
      className={cn(
        ROW,
        "group border-b border-divider outline-none last:border-b-0 md:border-b-0 md:transition-colors md:focus-within:bg-surface md:focus-within:shadow-[inset_0_0_0_1px_var(--border)] md:hover:bg-surface md:hover:shadow-[inset_0_0_0_1px_var(--border)]",
        fresh && "animate-fresh",
      )}
    >
      <span className="font-mono text-[11px] leading-[22px] text-muted-foreground md:text-xs">
        {entry.time}
      </span>
      <Node entry={entry} fresh={showSaved} />
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 leading-[22px]">
        <span
          className={cn(
            "text-[15px] break-words",
            entry.isBlocker && entry.resolvedAt && "text-subtle-foreground",
          )}
        >
          <EntryText entry={entry} />
          <SourceLink entry={entry} />
        </span>
        {entry.isBlocker ? entry.resolvedAt ? <ResolvedBadge /> : <BlockerBadge /> : null}
        {showSaved ? (
          <span
            className="inline-flex items-center gap-1 text-xs font-medium text-link"
            role="status"
          >
            <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
            Saved
          </span>
        ) : null}
      </div>
      {/* Shown on hover or focus; phones have no hover, so there they open under the line once it has focus. */}
      <div className="hidden gap-0.5 transition-opacity group-focus-within:flex max-md:col-start-3 max-md:pt-1 md:-mt-[7px] md:flex md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
        {entry.isBlocker && onResolve ? (
          entry.resolvedAt ? (
            <Button
              variant="icon"
              size="icon"
              aria-label="Reopen blocker"
              title="Reopen blocker"
              onClick={() => onResolve(entry, false)}
            >
              <RotateCcw className="size-[15px]" strokeWidth={1.75} />
            </Button>
          ) : (
            <Button
              variant="icon"
              size="icon"
              aria-label="Resolve blocker"
              title="Resolve blocker"
              onClick={() => onResolve(entry, true)}
            >
              <CircleCheck className="size-[15px]" strokeWidth={1.75} />
            </Button>
          )
        ) : null}
        <Button variant="icon" size="icon" aria-label="Edit entry" onClick={startEdit}>
          <Pencil className="size-[15px]" strokeWidth={1.75} />
        </Button>
        <Button
          variant="icon"
          size="icon"
          aria-label="Delete entry"
          onClick={() => onDelete(entry)}
        >
          <Trash className="size-[15px]" strokeWidth={1.75} />
        </Button>
      </div>
    </div>
  );
}

const NODE_ICONS = { github: GitPullRequest, jira: SquareKanban, confluence: FileText } as const;

/** The dot on the rail: hollow for typed lines, an icon for imported ones, red for blockers. */
function Node({ entry, fresh }: { entry: EntryView; fresh?: boolean }) {
  let mark: React.ReactNode;
  if (entry.isBlocker && entry.resolvedAt) {
    mark = (
      <span className="size-[9px] rounded-full border-2 border-blocker-border bg-background" />
    );
  } else if (entry.isBlocker) {
    mark = (
      <span className="size-[9px] rounded-full bg-blocker shadow-[0_0_0_4px_var(--blocker-soft)]" />
    );
  } else if (entry.source !== "manual") {
    const Icon = NODE_ICONS[entry.source];
    mark = (
      <span className="grid size-[22px] place-items-center rounded-full border border-border-strong bg-surface-solid text-subtle-foreground">
        <Icon className="size-3" strokeWidth={2} aria-hidden />
      </span>
    );
  } else {
    mark = (
      <span
        className={cn(
          "size-[9px] rounded-full border-2 border-border-strong bg-background",
          fresh && "border-primary",
        )}
      />
    );
  }
  return <span className="relative z-10 grid h-[22px] w-5 place-items-center">{mark}</span>;
}

const STATUS_COLOURS: Record<StatusTone, string> = {
  open: "text-pr-open",
  reviewed: "text-pr-reviewed",
  approved: "text-pr-approved",
  merged: "text-pr-merged",
  closed: "text-pr-closed",
};

/**
 * Imported lines carry a status ("Merged - PAY-7 - …", "Moved PAY-7 to Staging: …",
 * "Published page in …"), shown in its stage's colour (see lib/integrations/status-tone.ts).
 */
function EntryText({ entry }: { entry: EntryView }) {
  const parts = entry.source === "manual" ? null : statusParts(entry.source, entry.text);
  if (!parts) return <>{entry.text}</>;
  return (
    <>
      {parts.before}
      <span className={cn("font-semibold", STATUS_COLOURS[parts.tone])}>{parts.word}</span>
      {parts.after}
    </>
  );
}

const SOURCES = {
  github: { label: "Open on GitHub" },
  jira: { label: "Open in Jira" },
  confluence: { label: "Open in Confluence" },
} as const;

/** Imported entries link back to the pull request, issue or page they came from. */
function SourceLink({ entry }: { entry: EntryView }) {
  if (entry.source === "manual" || !entry.url?.startsWith("https://")) return null;
  const { label } = SOURCES[entry.source];
  return (
    <a
      href={entry.url}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
      // Inline at the end of the text, so it wraps with the last word instead of onto its own line.
      className="-my-1 ml-1 inline-flex rounded-md p-1 align-[-3px] text-muted-foreground hover:text-link focus-visible:text-link"
    >
      <ArrowUpRight className="size-3.5" strokeWidth={2} aria-hidden />
    </a>
  );
}
