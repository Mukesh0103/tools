import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchConfluenceActivity,
  toConfluenceActivities,
  verifyConfluence,
  type ConfluencePage,
} from "@/lib/integrations/confluence";

const ME = "acc-me";
const SITE = "https://acme.atlassian.net";
const CLOUD_ID = "505c2f65-3256-405a-a3cb-c84f09bc987f";
const GATEWAY = `https://api.atlassian.com/ex/confluence/${CLOUD_ID}`;
const DAY = "2026-10-05";
const range = { start: DAY, end: DAY };

function page(versions: ConfluencePage["versions"], over: Partial<ConfluencePage> = {}) {
  return {
    id: "123",
    type: "page" as const,
    title: "Spike: Afterpay on the booking page",
    space: "Payments",
    webui: "/spaces/PAY/pages/123/Spike",
    versions,
    ...over,
  };
}

const v = (number: number, createdAt: string, authorId = ME) => ({ number, createdAt, authorId });

function map(pages: ConfluencePage[], r = range, tz = "UTC") {
  return toConfluenceActivities({ siteUrl: SITE, accountId: ME, pages, range: r, tz });
}

describe("toConfluenceActivities", () => {
  it("logs a page published in the range once, with a link to it", () => {
    const [a, ...rest] = map([page([v(2, `${DAY}T15:00:00Z`), v(1, `${DAY}T10:00:00Z`)])]);
    expect(rest).toEqual([]);
    expect(a).toMatchObject({
      source: "confluence",
      externalId: "confluence:acme.atlassian.net:123:published",
      text: "Published page in Payments: Spike: Afterpay on the booking page",
      url: `${SITE}/wiki/spaces/PAY/pages/123/Spike`,
      date: DAY,
    });
    // The time is the day's last edit.
    expect(a!.occurredAt.toISOString()).toBe(`${DAY}T15:00:00.000Z`);
  });

  it("logs one update per page per day, for your own edits only", () => {
    const r = { start: "2026-10-05", end: "2026-10-06" };
    const out = map(
      [
        page([
          v(9, "2026-10-06T09:00:00Z", "someone-else"),
          v(8, "2026-10-06T08:00:00Z"),
          v(7, "2026-10-05T17:00:00Z"),
          v(6, "2026-10-05T11:00:00Z"),
          v(1, "2026-09-01T10:00:00Z"),
        ]),
      ],
      r,
    );
    expect(out.map((a) => [a.externalId, a.text])).toEqual([
      [
        "confluence:acme.atlassian.net:123:updated:2026-10-05",
        "Updated page in Payments: Spike: Afterpay on the booking page",
      ],
      [
        "confluence:acme.atlassian.net:123:updated:2026-10-06",
        "Updated page in Payments: Spike: Afterpay on the booking page",
      ],
    ]);
  });

  it("skips pages only other people edited, and edits outside the range", () => {
    expect(
      map([
        page([v(3, `${DAY}T10:00:00Z`, "someone-else")]),
        page([v(2, "2026-10-04T23:30:00Z")], { id: "456" }),
      ]),
    ).toEqual([]);
  });

  it("places edits on the user's local day", () => {
    // 23:30 UTC on the 4th is the 5th in Kolkata.
    const [a] = map([page([v(2, "2026-10-04T23:30:00Z")])], range, "Asia/Kolkata");
    expect(a?.date).toBe(DAY);
  });

  it("names blog posts, works without a space, and never links off-site", () => {
    const [a] = map([
      page([v(1, `${DAY}T10:00:00Z`)], {
        type: "blogpost",
        space: null,
        title: "  Q4   wins ",
        webui: "//evil.example/x",
      }),
    ]);
    expect(a?.text).toBe("Published blog post: Q4 wins");
    expect(a?.url).toBe(`${SITE}/wiki/pages/viewpage.action?pageId=123`);
  });
});

type Route = (url: string) => Response | undefined;
const fetchMock = vi.fn();
function serve(...routes: Route[]) {
  fetchMock.mockImplementation(async (input: string | URL | Request) => {
    const url = String(input);
    for (const route of routes) {
      const res = route(url);
      if (res) return res;
    }
    return new Response("not found", { status: 404 });
  });
}
const at =
  (prefix: string, status: number, body: unknown): Route =>
  (u) =>
    u.startsWith(prefix) ? Response.json(body, { status }) : undefined;
const calledUrls = () => fetchMock.mock.calls.map(([u]) => String(u));
const creds = { siteUrl: SITE, email: "ada@acme.test", token: "token-123" };

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("verifyConfluence", () => {
  const me = { accountId: ME, displayName: "Ada", type: "known" };

  it("uses the site address for a plain token, and checks it can search", async () => {
    serve(
      at(`${SITE}/wiki/rest/api/user/current`, 200, me),
      at(`${SITE}/wiki/rest/api/search`, 200, { results: [] }),
    );
    expect(await verifyConfluence(creds)).toEqual({
      accountId: ME,
      displayName: "Ada",
      apiUrl: null,
    });
    expect(calledUrls()[1]).toContain("contributor%20%3D%20currentUser()");
  });

  it("treats Confluence's anonymous user as a rejected token", async () => {
    serve(
      at(`${SITE}/wiki/rest/api/user/current`, 200, { type: "anonymous" }),
      at(`${SITE}/_edge/tenant_info`, 404, {}),
    );
    await expect(verifyConfluence(creds)).rejects.toThrow(/didn't accept this email and API token/);
  });

  it("falls back to Atlassian's gateway for a token with scopes", async () => {
    serve(
      at(`${SITE}/wiki/rest/api/user/current`, 401, { message: "Unauthorized" }),
      at(`${SITE}/_edge/tenant_info`, 200, { cloudId: CLOUD_ID }),
      at(`${GATEWAY}/wiki/rest/api/user/current`, 200, me),
      at(`${GATEWAY}/wiki/rest/api/search`, 200, { results: [] }),
    );
    expect(await verifyConfluence(creds)).toEqual({
      accountId: ME,
      displayName: "Ada",
      apiUrl: GATEWAY,
    });
  });

  it("says when a scoped token is missing scopes", async () => {
    serve(
      at(`${SITE}/wiki/rest/api/user/current`, 401, { message: "Unauthorized" }),
      at(`${SITE}/_edge/tenant_info`, 200, { cloudId: CLOUD_ID }),
      at(`${GATEWAY}/wiki/rest/api/user/current`, 200, me),
      at(`${GATEWAY}/wiki/rest/api/search`, 401, { message: "Unauthorized; scope does not match" }),
    );
    await expect(verifyConfluence(creds)).rejects.toThrow(/missing scopes.*search:confluence/);
  });
});

describe("fetchConfluenceActivity", () => {
  const result = (id: string, type = "page") => ({
    content: { id, type, _links: { webui: `/spaces/PAY/pages/${id}/T` } },
    title: `Page ${id}`,
    resultGlobalContainer: { title: "Payments" },
  });

  it("searches from a day early, reads each page's history and skips pages that went away", async () => {
    serve(
      at(`${SITE}/wiki/rest/api/search`, 200, {
        results: [
          result("1"),
          result("2", "blogpost"),
          result("3"),
          { content: { id: "x", type: "attachment" } },
        ],
        // A next link that tries to leave the search API is ignored.
        _links: { next: "https://evil.example/steal" },
      }),
      at(`${SITE}/wiki/api/v2/pages/1/versions`, 200, { results: [v(1, `${DAY}T10:00:00Z`)] }),
      at(`${SITE}/wiki/api/v2/blogposts/2/versions`, 200, { results: [v(4, `${DAY}T12:00:00Z`)] }),
      at(`${SITE}/wiki/api/v2/pages/3/versions`, 404, {}),
    );
    const out = await fetchConfluenceActivity({ creds, accountId: ME, range, tz: "UTC" });
    expect(out.map((a) => a.text)).toEqual([
      "Published page in Payments: Page 1",
      "Updated blog post in Payments: Page 2",
    ]);
    const search = decodeURIComponent(calledUrls()[0]!);
    expect(search).toContain('lastmodified >= "2026/10/04"');
    expect(calledUrls().some((u) => u.includes("evil.example"))).toBe(false);
    expect(calledUrls().some((u) => u.includes("/x/"))).toBe(false);
  });

  it("fails the sync when the token stops working", async () => {
    serve(at(`${SITE}/wiki/rest/api/search`, 401, {}));
    await expect(
      fetchConfluenceActivity({ creds, accountId: ME, range, tz: "UTC" }),
    ).rejects.toThrow(/rejected the email and API token/);
  });
});
