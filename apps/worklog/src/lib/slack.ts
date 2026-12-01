import "server-only";

/**
 * Slack incoming webhooks only. The server posts to this URL, so anything that
 * isn't hooks.slack.com/services/… is refused rather than fetched.
 */
export function isSlackWebhookUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "hooks.slack.com" &&
      url.port === "" &&
      url.username === "" &&
      url.password === "" &&
      /^\/services\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export type SlackResult = { ok: true } | { ok: false; error: string };

/** Posts `text` (already in Slack mrkdwn) to an incoming webhook. Never throws. */
export async function postToSlack(webhook: string, text: string): Promise<SlackResult> {
  if (!isSlackWebhookUrl(webhook)) return { ok: false, error: "Not a Slack webhook URL." };
  try {
    const res = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, unfurl_links: false, unfurl_media: false }),
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok) return { ok: true };
    // Slack answers with a short code such as "no_service" or "channel_is_archived".
    const reason = (await res.text().catch(() => "")).slice(0, 80);
    if (res.status === 404 || reason === "no_service") {
      return { ok: false, error: "Slack says this webhook no longer exists. Add a new one." };
    }
    return {
      ok: false,
      error: `Slack refused the post (${res.status}${reason ? `: ${reason}` : ""}).`,
    };
  } catch {
    return { ok: false, error: "Couldn't reach Slack." };
  }
}
