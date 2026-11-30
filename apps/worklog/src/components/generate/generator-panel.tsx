"use client";

import { CalendarX2, Check, CircleAlert, Copy, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { GenerateResult } from "@/app/api/generate/route";
import { Button } from "@/components/ui/button";
import { GENERATE_EVENT, useWindowKeydown, type GenerateShortcutType } from "@/hooks/use-shortcuts";
import { track } from "@/lib/analytics";
import { formatRangeLabel, type DateRange } from "@/lib/dates";
import type { GenerationType, StandupFormat } from "@/lib/db/schema";
import { cn, pluralize } from "@/lib/utils";
import { saveGenerationEdit } from "@/server/actions/settings";
import { copyOutput } from "./output-format";
import { OutputPanel, type OutputPanelHandle } from "./output-panel";
import { RangePicker, type RangePreset } from "./range-picker";

const TYPES: {
  value: GenerationType;
  label: string;
  title: string;
  about: string;
  keys?: string[];
}[] = [
  {
    value: "standup",
    label: "Standup",
    title: "Standup update",
    about: "Yesterday, today and blockers",
  },
  {
    value: "weekly",
    label: "Weekly",
    title: "Weekly summary",
    about: "What shipped, what moved",
    keys: ["G", "W"],
  },
  {
    value: "appraisal",
    label: "Appraisal",
    title: "Appraisal notes",
    about: "Impact over months, grouped by theme",
    keys: ["G", "A"],
  },
];

type Status = "idle" | "loading" | "done" | "empty" | "error";

export type SavedGeneration = {
  id: string;
  type: GenerationType;
  range: DateRange;
  output: string;
  savedLabel: string;
};

export function GeneratorPanel({
  initialType,
  defaultRanges,
  presets,
  today,
  standupFormat,
  autoStart,
  saved,
}: {
  initialType: GenerationType;
  defaultRanges: Record<GenerationType, DateRange>;
  presets: Record<GenerationType, RangePreset[]>;
  today: string;
  standupFormat: StandupFormat;
  autoStart: boolean;
  saved?: SavedGeneration;
}) {
  const router = useRouter();
  const [type, setType] = useState<GenerationType>(saved?.type ?? initialType);
  const [ranges, setRanges] = useState<Record<GenerationType, DateRange>>(() =>
    saved ? { ...defaultRanges, [saved.type]: saved.range } : defaultRanges,
  );
  const [status, setStatus] = useState<Status>(saved ? "done" : "idle");
  const [text, setText] = useState(saved?.output ?? "");
  const [meta, setMeta] = useState(saved ? saved.savedLabel : "");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [version, setVersion] = useState(0);

  const generationId = useRef<string | null>(saved?.id ?? null);
  const abortRef = useRef<AbortController | null>(null);
  const panelRef = useRef<OutputPanelHandle>(null);
  const copiedTimer = useRef<number | undefined>(undefined);
  const lastRequest = useRef<{ type: GenerationType; range: DateRange } | null>(
    saved ? { type: saved.type, range: saved.range } : null,
  );

  const current = TYPES.find((t) => t.value === type)!;
  const range = ranges[type];
  const loading = status === "loading";
  const hasOutput = status === "done" && text.length > 0;

  const generate = useCallback(
    async (opts: { type?: GenerationType } = {}) => {
      const t = opts.type ?? type;
      const r = ranges[t];
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setType(t);
      setStatus("loading");
      setText("");
      setError(null);
      setCopied(false);
      setMeta("");
      setVersion((v) => v + 1);
      generationId.current = null;
      lastRequest.current = { type: t, range: r };
      track("generation_started", { type: t });

      try {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: t, range: r, format: standupFormat }),
          signal: controller.signal,
        });
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
          if (body.code === "EMPTY_RANGE") {
            setStatus("empty");
            return;
          }
          track("generation_failed", { type: t, code: body.code ?? String(res.status) });
          setStatus("error");
          setError(body.message ?? "Something went wrong. Try again.");
          return;
        }
        const result = (await res.json()) as GenerateResult;
        generationId.current = result.id;
        setText(result.output);
        setMeta(`From ${pluralize(result.entryCount, "entry", "entries")}`);
        setStatus("done");
        track("generation_completed", { type: t });
      } catch (e) {
        if (controller.signal.aborted) return;
        console.error(e);
        track("generation_failed", { type: t, code: "NETWORK" });
        setStatus("error");
        setError("Check your connection and try again.");
      }
    },
    [type, ranges, standupFormat, router],
  );

  const copy = useCallback(async () => {
    const value = panelRef.current?.getText() ?? text;
    if (!value) return;
    try {
      await copyOutput(value);
    } catch {
      toast.error("Couldn’t copy. Select the text and copy it manually.");
      return;
    }
    setCopied(true);
    window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(false), 1800);
    toast.success(`${current.label} copied to clipboard`);
    track("output_copied", { type, edited: Boolean(panelRef.current?.isEdited()) });
    if (generationId.current && panelRef.current?.isEdited()) {
      void saveGenerationEdit({ id: generationId.current, output: value });
    }
  }, [text, current.label, type]);

  const onKeydown = useCallback(
    (event: KeyboardEvent) => {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== "c" ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const selection = window.getSelection()?.toString() ?? "";
      if (selection.length > 0 || !hasOutput) return;
      event.preventDefault();
      void copy();
    },
    [copy, hasOutput],
  );
  useWindowKeydown(onKeydown);

  useEffect(() => {
    const onShortcut = (e: Event) =>
      void generate({ type: (e as CustomEvent<GenerateShortcutType>).detail });
    window.addEventListener(GENERATE_EVENT, onShortcut);
    return () => window.removeEventListener(GENERATE_EVENT, onShortcut);
  }, [generate]);

  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStart && !autoStarted.current) {
      autoStarted.current = true;
      router.replace(`/generate?type=${initialType}`, { scroll: false });
      void generate({ type: initialType });
    }
  }, [autoStart, initialType, generate, router]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const requested = TYPES.find((t) => t.value === (lastRequest.current?.type ?? type))!;
  const outputTitle = requested.title;

  const copyButton = (
    <Button
      size="sm"
      onClick={() => void copy()}
      disabled={!hasOutput}
      variant={copied ? "soft" : "primary"}
      className="max-md:h-11"
    >
      {copied ? (
        <>
          <Check className="size-[15px]" strokeWidth={2.25} aria-hidden />
          Copied
        </>
      ) : (
        <>
          <Copy className="size-[15px]" strokeWidth={1.75} aria-hidden />
          Copy
        </>
      )}
    </Button>
  );

  return (
    <div className="flex w-full max-w-[1120px] flex-col gap-6 px-5 pt-12 pb-10 md:gap-7 md:px-10 xl:px-14">
      <header className="flex flex-col gap-1.5">
        <span className="eyebrow">Your log, written up</span>
        <h1 className="font-display text-[40px] leading-none font-semibold tracking-[-0.03em] md:text-[52px]">
          Generate
        </h1>
      </header>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-7">
        <section aria-label="Generator" className="flex flex-col gap-5 lg:w-[340px] lg:shrink-0">
          <div
            role="group"
            aria-labelledby="type-label"
            className="grid grid-cols-3 gap-2 lg:grid-cols-1"
          >
            <span id="type-label" className="col-span-full eyebrow">
              Output
            </span>
            {TYPES.map((t) => {
              const on = t.value === type;
              return (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={on}
                  aria-label={t.label}
                  aria-describedby={`type-${t.value}-about`}
                  onClick={() => {
                    setType(t.value);
                    setCopied(false);
                  }}
                  className={cn(
                    "flex items-start gap-3 rounded-2xl border p-3 text-left backdrop-blur-xl backdrop-saturate-150 transition-[border-color,box-shadow] lg:p-3.5",
                    on
                      ? "border-primary-soft-border bg-primary-soft shadow-[0_0_0_3px_var(--primary-ring)]"
                      : "border-border bg-surface hover:border-border-strong",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-px hidden size-[18px] shrink-0 place-items-center rounded-full border-[1.5px] border-border-strong lg:grid",
                      on && "border-primary bg-primary text-primary-foreground",
                    )}
                  >
                    {on ? <Check className="size-[11px]" strokeWidth={3.5} /> : null}
                  </span>
                  <span className="flex min-w-0 grow flex-col gap-0.5">
                    <span className="text-[15px] font-semibold">{t.label}</span>
                    <span
                      id={`type-${t.value}-about`}
                      className="hidden text-[13px] text-subtle-foreground lg:block"
                    >
                      {t.about}
                    </span>
                  </span>
                  {t.keys ? (
                    <span aria-hidden className="hidden gap-[3px] lg:flex">
                      {t.keys.map((k) => (
                        <kbd key={k} className="kbd">
                          {k}
                        </kbd>
                      ))}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2">
            <span className="eyebrow">Date range</span>
            <RangePicker
              value={range}
              presets={presets[type]}
              today={today}
              open={pickerOpen}
              onOpenChange={setPickerOpen}
              onChange={(r) => setRanges((prev) => ({ ...prev, [type]: r }))}
              className="w-full"
            />
            <div role="group" aria-label="Quick ranges" className="flex flex-wrap gap-1.5">
              {presets[type].slice(0, 3).map((p) => {
                const on = p.range.start === range.start && p.range.end === range.end;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setRanges((prev) => ({ ...prev, [type]: p.range }))}
                    className={cn(
                      "h-[30px] rounded-full border border-border-strong bg-surface px-3 text-xs font-medium text-subtle-foreground transition-colors hover:text-foreground",
                      on && "border-foreground bg-foreground text-background hover:text-background",
                    )}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <Button
            variant="primary"
            size="lg"
            className="gap-2.5 max-md:h-12"
            onClick={() => void generate()}
            disabled={loading}
          >
            <Sparkles className="size-[18px]" strokeWidth={2} aria-hidden />
            Generate
          </Button>
          <p className="hidden text-xs leading-normal text-muted-foreground lg:block">
            Written by Claude from the entries in this range. Every result is saved to History.
          </p>
        </section>

        <section
          aria-label="Output"
          className="flex min-h-[360px] min-w-0 grow flex-col overflow-hidden rounded-[20px] glass shadow-lift"
        >
          <div className="flex items-center gap-3 border-b border-border py-3 pr-3 pl-5 md:pl-6">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="font-display text-lg font-semibold tracking-[-0.02em]">
                {status === "idle" ? current.title : outputTitle}
              </span>
              {meta ? (
                <span className="font-mono text-[11px] text-muted-foreground">{meta}</span>
              ) : null}
            </div>
            {loading ? (
              <span
                className="ml-auto flex items-center gap-2 text-xs text-muted-foreground md:ml-0"
                role="status"
              >
                <span
                  aria-hidden
                  className="size-1.5 animate-pulse rounded-full bg-primary shadow-[0_0_8px_var(--primary)]"
                />
                Generating…
              </span>
            ) : null}
            <div className="ml-auto hidden gap-2 md:flex">
              <Button
                size="sm"
                onClick={() => void generate()}
                disabled={status === "idle" || loading}
              >
                <RefreshCw className="size-[15px]" strokeWidth={1.75} aria-hidden />
                Regenerate
              </Button>
              {copyButton}
            </div>
          </div>

          <div className="flex grow flex-col px-5 pt-5 pb-6 md:px-7 md:pt-6 md:pb-7">
            {status === "idle" ? (
              <p className="text-sm leading-relaxed text-muted-foreground">
                Pick an output and a date range, then press Generate. The text lands here and you
                can edit it before copying.
              </p>
            ) : status === "empty" ? (
              <EmptyRange
                range={lastRequest.current?.range ?? range}
                onChangeRange={() => setPickerOpen(true)}
              />
            ) : status === "error" && error ? (
              <div role="alert" className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <span className="flex items-center gap-2 text-sm font-semibold text-blocker-soft-foreground">
                    <CircleAlert className="size-4" aria-hidden />
                    Couldn’t create your {requested.label.toLowerCase()}
                  </span>
                  <span className="text-[13px] leading-normal text-subtle-foreground">{error}</span>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => void generate()}>
                    Retry
                  </Button>
                </div>
              </div>
            ) : (
              <OutputPanel
                ref={panelRef}
                text={text}
                version={version}
                label={`Generated ${outputTitle.toLowerCase()}, editable`}
              />
            )}
          </div>

          {hasOutput ? (
            <div className="hidden items-center gap-2.5 border-t border-border bg-hover px-6 py-3 text-xs text-muted-foreground md:flex">
              Click anywhere in the text to edit it before copying
              <span className="ml-auto flex items-center gap-1.5">
                <kbd className="kbd">⌘</kbd>
                <kbd className="kbd">C</kbd>
                copies it all
              </span>
            </div>
          ) : null}
        </section>
      </div>

      {status === "done" ? (
        <div className="grid grid-cols-2 gap-2 md:hidden">
          <Button className="h-12" onClick={() => void generate()}>
            <RefreshCw className="size-[15px]" aria-hidden />
            Regenerate
          </Button>
          <Button
            variant={copied ? "soft" : "primary"}
            className="h-12"
            disabled={!hasOutput}
            onClick={() => void copy()}
          >
            {copied ? (
              <Check className="size-[15px]" aria-hidden />
            ) : (
              <Copy className="size-[15px]" aria-hidden />
            )}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function EmptyRange({ range, onChangeRange }: { range: DateRange; onChangeRange: () => void }) {
  return (
    <div className={cn("flex grow flex-col items-center justify-center gap-3 py-8 text-center")}>
      <CalendarX2 className="size-6 text-muted-foreground" strokeWidth={1.5} aria-hidden />
      <span className="text-sm font-semibold">No entries from {formatRangeLabel(range)}</span>
      <span className="max-w-[260px] text-[13px] leading-normal text-subtle-foreground">
        Widen the range, or log what you did and come back.
      </span>
      <div className="mt-1 flex gap-2">
        <Button size="sm" onClick={onChangeRange}>
          Change range
        </Button>
        <Button asChild variant="primary" size="sm">
          <Link href="/today">Log an entry</Link>
        </Button>
      </div>
    </div>
  );
}
