"use client";

import { CircleAlert, ExternalLink, Hash } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { removeSlackWebhook, saveSlackWebhook } from "@/server/actions/settings";
import { Row, RowLabel } from "./layout";

export type SlackStatus = { connected: boolean; lastError: string | null };

/** Where the morning standup is posted. Only offered once auto-drafting is on. */
export function SlackRow({ status }: { status: SlackStatus }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  let description: React.ReactNode =
    "Post the morning standup to a channel through an incoming webhook.";
  if (status.lastError) {
    description = (
      <span className="inline-flex items-start gap-1 text-blocker-soft-foreground">
        <CircleAlert className="mt-px size-3.5 shrink-0" strokeWidth={2} aria-hidden />
        {status.lastError}
      </span>
    );
  } else if (status.connected) {
    description = "Each morning’s standup is posted to your channel as it’s drafted.";
  }

  return (
    <Row>
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border-strong bg-hover">
          <Hash className="size-[18px] text-subtle-foreground" strokeWidth={1.75} aria-hidden />
        </span>
        <RowLabel
          title={
            <span className="flex items-center gap-2">
              Post to Slack
              {status.connected && !status.lastError ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-pr-open">
                  <span aria-hidden className="size-1.5 rounded-full bg-pr-open" />
                  Connected
                </span>
              ) : null}
            </span>
          }
          description={description}
        />
      </div>
      <div className="flex shrink-0 gap-2">
        {status.connected ? (
          <>
            {status.lastError ? <WebhookDialog label="Replace" /> : null}
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const res = await removeSlackWebhook();
                  if (!res.ok) toast.error(res.error);
                  else {
                    toast("Slack disconnected");
                    router.refresh();
                  }
                })
              }
            >
              {pending ? "Removing…" : "Remove"}
            </Button>
          </>
        ) : (
          <WebhookDialog label="Add webhook" />
        )}
      </div>
    </Row>
  );
}

const field =
  "h-11 rounded-xl border border-border-strong bg-hover px-3.5 font-mono text-[13px] text-foreground outline-none focus:border-primary focus:ring-3 focus:ring-primary-ring";

function WebhookDialog({ label }: { label: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const errorId = useId();

  function submit(form: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await saveSlackWebhook(form.get("webhook"));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setOpen(false);
      toast.success("Slack connected. We posted a hello to check it works.");
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant={label === "Add webhook" ? "primary" : "ghost"} size="sm">
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Post standups to Slack</DialogTitle>
        <DialogDescription>
          Worklog posts each morning’s standup to the channel this webhook belongs to. It can’t read
          anything in Slack.
        </DialogDescription>
        <form
          action={submit}
          className="flex flex-col gap-3.5"
          aria-describedby={error ? errorId : undefined}
        >
          <label className="flex flex-col gap-1.5 text-xs font-medium text-subtle-foreground">
            Webhook URL
            <input
              name="webhook"
              type="url"
              required
              autoComplete="off"
              spellCheck={false}
              placeholder="https://hooks.slack.com/services/…"
              className={field}
            />
          </label>
          <p className="text-xs leading-relaxed text-muted-foreground">
            In Slack,{" "}
            <a
              href="https://api.slack.com/messaging/webhooks"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-link hover:text-link-hover"
            >
              create an incoming webhook
              <ExternalLink className="size-3" aria-hidden />
            </a>{" "}
            for your standup channel and paste its URL. It’s stored encrypted, and we post a short
            hello to check it works.
          </p>
          {error ? (
            <p
              id={errorId}
              role="alert"
              className="flex items-start gap-2 text-[13px] text-blocker-soft-foreground"
            >
              <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 pt-1">
            <Button size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={pending}>
              {pending ? "Checking…" : "Connect"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
