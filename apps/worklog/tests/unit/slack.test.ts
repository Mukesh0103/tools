import { afterEach, describe, expect, it, vi } from "vitest";
import { isSlackWebhookUrl, postToSlack } from "@/lib/slack";

const HOOK = "https://hooks.slack.com/services/T000/B000/XXXXXXXX";

describe("isSlackWebhookUrl", () => {
  it("accepts Slack incoming webhooks only", () => {
    expect(isSlackWebhookUrl(HOOK)).toBe(true);
    for (const url of [
      "http://hooks.slack.com/services/T000/B000/X",
      "https://hooks.slack.com.evil.test/services/T000/B000/X",
      "https://evil.test/?u=https://hooks.slack.com/services/T/B/X",
      "https://hooks.slack.com:8443/services/T000/B000/X",
      "https://hooks.slack.com/triggers/T000/123/abc",
      "https://user@hooks.slack.com/services/T000/B000/X/../../../x",
      "not a url",
    ]) {
      expect(isSlackWebhookUrl(url), url).toBe(false);
    }
  });
});

describe("postToSlack", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("posts the text as JSON without link previews", async () => {
    const fetch = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetch);
    expect(await postToSlack(HOOK, "*Today*")).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith(
      HOOK,
      expect.objectContaining({
        method: "POST",
        redirect: "error",
        body: JSON.stringify({ text: "*Today*", unfurl_links: false, unfurl_media: false }),
      }),
    );
  });

  it("explains a revoked webhook, and never throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("no_service", { status: 404 })),
    );
    expect(await postToSlack(HOOK, "x")).toEqual({
      ok: false,
      error: "Slack says this webhook no longer exists. Add a new one.",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("offline"))),
    );
    expect(await postToSlack(HOOK, "x")).toEqual({ ok: false, error: "Couldn't reach Slack." });
  });

  it("refuses to fetch anything that isn't a Slack webhook", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await postToSlack("https://evil.test/hook", "x")).ok).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});
