import "server-only";
import { addDays, type DateRange, type ISODate } from "@/lib/dates";
import { activityWindow, IntegrationError, type Activity } from "./activity";
import { gatewayUrl, type JiraCredentials } from "./jira";

/**
 * Confluence Cloud activity: pages and blog posts you published or edited in the
 * range. One entry per page per day: "Published" on the day you created it,
 * "Updated" on each later day you edited it.
 *
 * CQL search finds the candidates (pages you've ever contributed to that were
 * changed since the range began, by anyone), then each one's version history
 * says which edits were yours and when. Drafts aren't versions, so they never show up.
 *
 * Same Atlassian API tokens as Jira: a plain token works at the site address, a
 * token with scopes only through the gateway (api.atlassian.com/ex/confluence/{cloudId}).
 */

export type ConfluenceCredentials = JiraCredentials;

/** Search pages of 50: three cover a busy week. */
const SEARCH_PAGES = 3;
const SEARCH_LIMIT = 50;
/** Pages whose history is read per sync, most recently changed first. */
const MAX_PAGES = 60;
const VERSION_PAGES = 2;
const CONCURRENCY = 4;

export const CONFLUENCE_SCOPES = [
  "search:confluence",
  "read:confluence-user",
  "read:page:confluence",
  "read:blogpost:confluence",
] as const;

const REJECTED =
  "Confluence didn't accept this email and API token. Use the email you sign in to Atlassian with and paste the whole token.";
const MISSING_SCOPES = `This token is missing scopes. Create one without scopes, or with ${CONFLUENCE_SCOPES.join(", ")}.`;
const FORBIDDEN = `Confluence refused access. A token with scopes needs ${CONFLUENCE_SCOPES.join(", ")}.`;

class ConfluenceRequestError extends IntegrationError {
  constructor(
    message: string,
    kind: "auth" | "unavailable",
    readonly status: number,
  ) {
    super(message, kind);
  }
}

async function atlassianMessage(res: Response): Promise<string | null> {
  const body = (await res.json().catch(() => null)) as {
    message?: unknown;
    errors?: { title?: unknown }[];
  } | null;
  const message = body?.message ?? body?.errors?.[0]?.title;
  return typeof message === "string" && message.length < 300 ? message : null;
}

async function confluence<T>(creds: ConfluenceCredentials, path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${creds.apiUrl ?? creds.siteUrl}${path}`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${creds.email}:${creds.token}`).toString("base64")}`,
        Accept: "application/json",
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new IntegrationError("Couldn't reach Confluence. Check the site address.", "unavailable");
  }
  if (res.status === 401) {
    const detail = await atlassianMessage(res);
    throw new ConfluenceRequestError(
      /scope/i.test(detail ?? "")
        ? MISSING_SCOPES
        : "Confluence rejected the email and API token. Connect again with a new token.",
      "auth",
      401,
    );
  }
  if (res.status === 403) throw new ConfluenceRequestError(FORBIDDEN, "auth", 403);
  if (res.status === 404) {
    throw new ConfluenceRequestError(
      "Confluence wasn't found on that site. Check the address.",
      "unavailable",
      404,
    );
  }
  if (!res.ok) {
    throw new ConfluenceRequestError(
      `Confluence returned an error (${res.status}). Try again later.`,
      "unavailable",
      res.status,
    );
  }
  return (await res.json()) as T;
}

type ConfluenceUser = { accountId?: string; displayName?: string; type?: string };

async function currentUser(creds: ConfluenceCredentials): Promise<ConfluenceUser> {
  const me = await confluence<ConfluenceUser>(creds, "/wiki/rest/api/user/current");
  // Confluence answers an unrecognised caller with an anonymous user rather than a 401.
  if (!me.accountId || me.type === "anonymous") {
    throw new ConfluenceRequestError(REJECTED, "auth", 401);
  }
  return me;
}

/**
 * Checks the email and token before they're saved, and works out where API calls
 * go: the site for a plain token, the gateway for a token with scopes. Also runs
 * one search, so a token that can't search fails here and not on the first sync.
 */
export async function verifyConfluence(
  creds: Omit<ConfluenceCredentials, "apiUrl">,
): Promise<{ accountId: string; displayName: string; apiUrl: string | null }> {
  const attempt = async (apiUrl: string | null) => {
    const withUrl = { ...creds, apiUrl };
    const me = await currentUser(withUrl);
    await confluence(withUrl, `/wiki/rest/api/search?limit=1&cql=${encodeURIComponent(MINE)}`);
    return { accountId: me.accountId!, displayName: me.displayName || creds.email, apiUrl };
  };

  try {
    return await attempt(null);
  } catch (error) {
    if (!(error instanceof ConfluenceRequestError) || error.status !== 401) throw error;
  }

  // The site said 401. A token with scopes is always refused there, so try the gateway.
  const apiUrl = await gatewayUrl(creds.siteUrl, "confluence");
  if (!apiUrl) throw new IntegrationError(REJECTED, "auth");
  try {
    return await attempt(apiUrl);
  } catch (error) {
    if (error instanceof ConfluenceRequestError && error.status === 401) {
      throw new IntegrationError(
        error.message === MISSING_SCOPES ? MISSING_SCOPES : REJECTED,
        "auth",
      );
    }
    throw error;
  }
}

const MINE = "contributor = currentUser() AND type IN (page, blogpost)";

type SearchResult = {
  content?: { id?: string; type?: string; _links?: { webui?: string } };
  title?: string;
  resultGlobalContainer?: { title?: string };
};

type SearchResponse = { results?: SearchResult[]; _links?: { next?: string } };

export type ConfluenceVersion = {
  number: number;
  authorId?: string;
  createdAt?: string;
};

type VersionsResponse = { results?: ConfluenceVersion[]; _links?: { next?: string } };

export type ConfluencePage = {
  id: string;
  type: "page" | "blogpost";
  title: string;
  space: string | null;
  /** Path under /wiki, e.g. "/spaces/PAY/pages/123/Title". */
  webui: string | null;
  versions: ConfluenceVersion[];
};

function cqlDate(date: ISODate): string {
  return date.replace(/-/g, "/");
}

/** Follows a `next` link only along the path it came from, so the token never leaves the API. */
function nextPath(next: string | undefined, prefix: string): string | null {
  if (!next) return null;
  const path = next.startsWith("/wiki/") ? next : `/wiki${next}`;
  return path.startsWith(prefix) ? path : null;
}

export async function fetchConfluenceActivity(opts: {
  creds: ConfluenceCredentials;
  accountId: string;
  range: DateRange;
  tz: string;
}): Promise<Activity[]> {
  // CQL dates use the site's zone, so ask from a day early; exact times are filtered below.
  const cql = `${MINE} AND lastmodified >= "${cqlDate(addDays(opts.range.start, -1))}" ORDER BY lastmodified DESC`;
  const found: SearchResult[] = [];
  let path: string | null =
    `/wiki/rest/api/search?limit=${SEARCH_LIMIT}&cql=${encodeURIComponent(cql)}`;
  for (let page = 0; page < SEARCH_PAGES && path; page++) {
    const res: SearchResponse = await confluence<SearchResponse>(opts.creds, path);
    found.push(...(res.results ?? []));
    path = nextPath(res._links?.next, "/wiki/rest/api/search?");
  }

  const candidates = found
    .filter(
      (r): r is SearchResult & { content: { id: string; type: "page" | "blogpost" } } =>
        Boolean(r.content?.id && /^\d+$/.test(r.content.id)) &&
        (r.content?.type === "page" || r.content?.type === "blogpost"),
    )
    .slice(0, MAX_PAGES);
  if (candidates.length === 0) return [];

  const window = activityWindow(opts.range, opts.tz);
  const pages: ConfluencePage[] = [];
  await forEachLimited(candidates, CONCURRENCY, async (r) => {
    const versions = await readVersions(opts.creds, r.content.type, r.content.id, window.start);
    if (versions === null) return;
    pages.push({
      id: r.content.id,
      type: r.content.type,
      title: r.title ?? "",
      space: r.resultGlobalContainer?.title ?? null,
      webui: r.content._links?.webui ?? null,
      versions,
    });
  });

  return toConfluenceActivities({
    siteUrl: opts.creds.siteUrl,
    accountId: opts.accountId,
    pages,
    range: opts.range,
    tz: opts.tz,
  });
}

/** Newest first, stopping once versions are older than the range. Null if the page went away. */
async function readVersions(
  creds: ConfluenceCredentials,
  type: "page" | "blogpost",
  id: string,
  since: Date,
): Promise<ConfluenceVersion[] | null> {
  const base = `/wiki/api/v2/${type === "page" ? "pages" : "blogposts"}/${id}/versions`;
  const versions: ConfluenceVersion[] = [];
  let path: string | null = `${base}?limit=50&sort=-modified-date`;
  try {
    for (let page = 0; page < VERSION_PAGES && path; page++) {
      const res: VersionsResponse = await confluence<VersionsResponse>(creds, path);
      const batch = res.results ?? [];
      versions.push(...batch);
      const oldest = batch.at(-1)?.createdAt;
      if (oldest && new Date(oldest) < since) break;
      path = nextPath(res._links?.next, `${base}?`);
    }
  } catch (error) {
    // Deleted, moved out of reach or a kind of page without history: skip it, keep the rest.
    if (error instanceof ConfluenceRequestError && error.kind === "unavailable") return null;
    throw error;
  }
  return versions;
}

const KIND = { page: "page", blogpost: "blog post" } as const;

/** Maps pages and their version histories to activities. Pure: no network, no clock. */
export function toConfluenceActivities(input: {
  siteUrl: string;
  accountId: string;
  pages: ConfluencePage[];
  range: DateRange;
  tz: string;
}): Activity[] {
  const window = activityWindow(input.range, input.tz);
  const host = new URL(input.siteUrl).host;
  const activities: Activity[] = [];

  for (const page of input.pages) {
    // The latest edit you made each day, and whether that day's edits include publishing it.
    const days = new Map<ISODate, { at: Date; published: boolean }>();
    for (const version of page.versions) {
      if (version.authorId !== input.accountId) continue;
      const when = window.dayOf(version.createdAt);
      if (!when) continue;
      const seen = days.get(when.date);
      days.set(when.date, {
        at: !seen || when.at > seen.at ? when.at : seen.at,
        published: Boolean(seen?.published) || version.number === 1,
      });
    }

    const title = page.title.replace(/\s+/g, " ").trim() || "Untitled";
    const where = page.space ? ` in ${page.space}` : "";
    const url =
      page.webui?.startsWith("/") && !page.webui.startsWith("//")
        ? `${input.siteUrl}/wiki${page.webui}`
        : `${input.siteUrl}/wiki/pages/viewpage.action?pageId=${page.id}`;

    for (const [date, day] of days) {
      activities.push({
        source: "confluence",
        externalId: day.published
          ? `confluence:${host}:${page.id}:published`
          : `confluence:${host}:${page.id}:updated:${date}`,
        occurredAt: day.at,
        date,
        text: `${day.published ? "Published" : "Updated"} ${KIND[page.type]}${where}: ${title}`,
        url,
      });
    }
  }

  return activities.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
}

async function forEachLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]!);
  });
  await Promise.all(workers);
}
