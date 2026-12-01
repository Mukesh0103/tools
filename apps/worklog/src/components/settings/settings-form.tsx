"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, ChevronDown, Download, LogOut } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Avatar } from "@/components/app/sidebar";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import type { IntegrationStatus } from "@/lib/integrations/types";
import { settingsSchema, type SettingsInput } from "@/lib/validators";
import { deleteAccount, saveSettings, signOutAction } from "@/server/actions/settings";
import { IntegrationsCard } from "./integrations-card";
import { Card, Row, RowLabel } from "./layout";
import { SlackRow, type SlackStatus } from "./slack-row";

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);

type Account = { name: string; email: string; initial: string; method: string };

export function SettingsForm({
  account,
  timeZones,
  defaults,
  integrations,
  aiAvailable,
  slack,
}: {
  account: Account;
  timeZones: { value: string; label: string }[];
  defaults: SettingsInput;
  integrations: IntegrationStatus[];
  /** True when the server has ANTHROPIC_API_KEY, so pull requests can be summarised. */
  aiAvailable: boolean;
  /** Whether a Slack webhook is saved. The URL itself stays on the server. */
  slack: SlackStatus;
}) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [, startTransition] = useTransition();
  const form = useForm<SettingsInput>({
    resolver: zodResolver(settingsSchema),
    defaultValues: defaults,
    mode: "onChange",
  });
  const values = useWatch({ control: form.control });
  const first = useRef(true);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      void form.handleSubmit((data) => {
        setStatus("saving");
        startTransition(async () => {
          const res = await saveSettings(data);
          if (res.ok) setStatus("saved");
          else {
            setStatus("idle");
            toast.error(res.error);
          }
        });
      })();
    }, 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(values)]);

  return (
    <div className="flex w-full max-w-[800px] flex-col gap-7 px-5 pt-12 pb-10 md:px-10">
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="eyebrow">Changes save as you go</span>
          <h1 className="font-display text-[40px] leading-none font-semibold tracking-[-0.03em] md:text-[52px]">
            Settings
          </h1>
        </div>
        <span
          className={`flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium ${
            status === "saved" ? "bg-primary-soft text-link" : "text-muted-foreground"
          }`}
          role="status"
          aria-live="polite"
        >
          {status === "saving" ? (
            "Saving…"
          ) : status === "saved" ? (
            <>
              <Check className="size-3.5" strokeWidth={2.5} aria-hidden /> Saved
            </>
          ) : null}
        </span>
      </div>

      <Card title="Account">
        <Row>
          <div className="flex items-center gap-3">
            <Avatar
              user={{ name: account.name, initial: account.initial, timezone: "" }}
              size={44}
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-semibold">{account.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                Signed in with {account.method}
                {account.email ? ` · ${account.email}` : ""}
              </span>
            </div>
          </div>
          <form action={signOutAction}>
            <Button type="submit" size="sm">
              <LogOut className="size-[15px]" strokeWidth={1.75} aria-hidden />
              Sign out
            </Button>
          </form>
        </Row>
      </Card>

      <Card title="Preferences">
        <Row>
          <RowLabel
            htmlFor="tz"
            title="Time zone"
            description="Decides where “today” starts and ends"
          />
          <div className="relative min-w-[200px] sm:max-w-[280px]">
            <select
              id="tz"
              {...form.register("timezone")}
              className="h-10 w-full appearance-none rounded-[10px] border border-border-strong bg-hover pr-8 pl-3 text-[13px] text-foreground [&>option]:bg-surface-solid"
            >
              {timeZones.map((z) => (
                <option key={z.value} value={z.value}>
                  {z.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden
            />
          </div>
        </Row>
        <Row>
          <RowLabel
            htmlFor="rem"
            title="Daily reminder"
            description="A reminder and a chime in Worklog if you haven’t logged anything by then"
          />
          <div className="flex items-center gap-3">
            <input
              id="rem"
              type="time"
              {...form.register("reminderTime")}
              onClick={(e) => {
                // Chrome only opens the picker from its clock icon; open it from anywhere.
                try {
                  e.currentTarget.showPicker();
                } catch {
                  // Unsupported (e.g. Safari desktop) — the field stays editable.
                }
              }}
              aria-invalid={Boolean(form.formState.errors.reminderTime)}
              className="h-10 w-[116px] cursor-pointer rounded-[10px] border border-border-strong bg-hover px-3 font-mono text-[13px] text-foreground"
            />
            <Controller
              control={form.control}
              name="reminderEnabled"
              render={({ field }) => (
                <Switch
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  aria-label={field.value ? "Daily reminder on" : "Daily reminder off"}
                />
              )}
            />
          </div>
        </Row>
        <Row>
          <RowLabel
            id="fmt-l"
            title="Default standup format"
            description="Sections splits your update into Yesterday, Today and Blockers"
          />
          <Controller
            control={form.control}
            name="standupFormat"
            render={({ field }) => (
              <Segmented
                size="sm"
                labelledBy="fmt-l"
                value={field.value}
                onChange={field.onChange}
                options={[
                  { value: "ytb", label: "Sections" },
                  { value: "bullets", label: "Bullets" },
                  { value: "paragraph", label: "Paragraph" },
                ]}
              />
            )}
          />
        </Row>
        <Row>
          <RowLabel id="th-l" title="Theme" description="Saved on this device" />
          <Segmented
            size="sm"
            labelledBy="th-l"
            value={mounted ? ((theme as "system" | "light" | "dark") ?? "dark") : "dark"}
            onChange={setTheme}
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
        </Row>
      </Card>

      <Card title="Morning standup">
        <Row>
          <RowLabel
            htmlFor="auto-time"
            title="Draft my standup each weekday"
            description="At this time Worklog imports your GitHub, Jira and Confluence activity, writes the standup and saves it to History, ready to copy from Today"
          />
          <div className="flex items-center gap-3">
            <div className="relative">
              <select
                id="auto-time"
                {...form.register("autoStandupTime")}
                className="h-10 w-[104px] appearance-none rounded-[10px] border border-border-strong bg-hover pr-8 pl-3 font-mono text-[13px] text-foreground [&>option]:bg-surface-solid"
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                strokeWidth={1.75}
                aria-hidden
              />
            </div>
            <Controller
              control={form.control}
              name="autoStandupEnabled"
              render={({ field }) => (
                <Switch
                  checked={Boolean(field.value)}
                  onCheckedChange={field.onChange}
                  aria-label={field.value ? "Morning standup on" : "Morning standup off"}
                />
              )}
            />
          </div>
        </Row>
        {values.autoStandupEnabled || slack.connected ? <SlackRow status={slack} /> : null}
      </Card>

      <IntegrationsCard
        integrations={integrations}
        // Only offered when the server has ANTHROPIC_API_KEY. Without it, PR titles are used.
        aiSetting={
          aiAvailable ? (
            <Row>
              <RowLabel
                id="ai-l"
                title="Summarise pull requests with AI"
                description="Claude reads the description, commits and changed files, and writes the line for you. Off: the pull request title is used."
              />
              <Controller
                control={form.control}
                name="aiSummaries"
                render={({ field }) => (
                  <Switch
                    checked={field.value !== false}
                    onCheckedChange={field.onChange}
                    aria-labelledby="ai-l"
                  />
                )}
              />
            </Row>
          ) : null
        }
      />

      <Card title="Your data">
        <Row>
          <RowLabel
            title="Export entries"
            description="Everything you’ve logged, with dates and blockers"
          />
          <div className="flex gap-2">
            <Button asChild size="sm">
              <a href="/api/export?format=md" download>
                <Download className="size-[15px]" strokeWidth={1.75} aria-hidden />
                Markdown
              </a>
            </Button>
            <Button asChild size="sm">
              <a href="/api/export?format=csv" download>
                <Download className="size-[15px]" strokeWidth={1.75} aria-hidden />
                CSV
              </a>
            </Button>
          </div>
        </Row>
        <Row>
          <RowLabel
            title="Delete account"
            description="Permanently removes all entries and saved outputs"
          />
          <DeleteAccount />
        </Row>
      </Card>
    </div>
  );
}

function DeleteAccount() {
  const [confirm, setConfirm] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <AlertDialog onOpenChange={() => setConfirm("")}>
      <AlertDialogTrigger asChild>
        <Button variant="danger" size="sm">
          Delete account
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>Delete your account?</AlertDialogTitle>
        <AlertDialogDescription>
          This permanently deletes every entry and saved output. It can’t be undone. Export your
          entries first if you want a copy.
        </AlertDialogDescription>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-subtle-foreground">
          Type “delete” to confirm
          <input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="off"
            className="h-11 rounded-xl border border-border-strong bg-hover px-3.5 text-sm text-foreground outline-none focus:border-blocker focus:ring-3 focus:ring-blocker-ring"
          />
        </label>
        <div className="flex justify-end gap-2">
          <AlertDialogCancel asChild>
            <Button size="sm">Cancel</Button>
          </AlertDialogCancel>
          <Button
            variant="destructive"
            size="sm"
            disabled={confirm !== "delete" || pending}
            onClick={() =>
              startTransition(async () => {
                const res = await deleteAccount(confirm);
                if (res && !res.ok) toast.error(res.error);
              })
            }
          >
            {pending ? "Deleting…" : "Delete account"}
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
