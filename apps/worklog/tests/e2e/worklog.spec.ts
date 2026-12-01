import { expect, test } from "@playwright/test";
import { logEntry, signInAsNewUser } from "./helpers";

// Every test signs in as its own new account, so tests don't share data and a
// retry starts clean.
test.beforeEach(async ({ page }) => {
  await signInAsNewUser(page);
});

test("log three entries, generate a standup, and copy it", async ({ page }) => {
  await page.goto("/today");
  const input = page.getByRole("textbox", { name: "New entry" });
  await expect(input).toBeFocused();
  // Scoped to main: while the page streams in, a hidden copy can sit outside it for a moment.
  await expect(page.getByRole("main").getByText("flags a blocker")).toBeVisible();

  await logEntry(page, "Fixed pagination bug in the invoices API");
  await logEntry(page, "Sprint planning, picked up three tickets");
  await logEntry(page, "Waiting on staging DB credentials !blocker");

  await expect(page.getByRole("heading", { name: "3 entries today" })).toBeVisible();
  const list = page.getByRole("region", { name: "3 entries today" });
  await expect(list.getByText("Waiting on staging DB credentials")).toBeVisible();
  await expect(list.getByText("Blocker", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "3 entries today" })).toBeVisible();

  await page.getByRole("link", { name: /Generate standup/ }).click();
  await page.waitForURL(/\/generate\?type=standup/);
  await page.getByRole("button", { name: "Generate", exact: true }).click();

  const output = page.getByRole("textbox", { name: "Generated standup update, editable" });
  await expect(output).toContainText("Waiting on staging DB credentials");
  await expect(output).toHaveAttribute("contenteditable", "true");
  await expect(output.locator("strong")).toHaveText(["Yesterday", "Today", "Blockers"]);
  await expect(page.getByText("From 3 entries")).toBeVisible();

  await output.click();
  await output.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  });
  await page.keyboard.type(" (pinged infra)");
  await page.getByRole("button", { name: /^Copy/ }).first().click();
  await expect(page.getByText("Standup copied to clipboard")).toBeVisible();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain("Blockers\n– Waiting on staging DB credentials (pinged infra)");
  expect(clip).not.toContain("**");

  await page.getByRole("link", { name: "History" }).first().click();
  const row = page
    .getByRole("listitem")
    .getByRole("link", { name: /^Standup/ })
    .first();
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.getByRole("textbox", { name: /editable/ })).toContainText("(pinged infra)");
});

test("the heading names the day, and forward stops at today", async ({ page }) => {
  await page.goto("/today");
  const heading = page.getByRole("heading", { level: 1 });
  const nav = page.getByRole("navigation", { name: "Change day" });
  await expect(heading).toHaveText("Today");
  await expect(nav.getByRole("button", { name: "Today" })).toBeDisabled();
  await expect(nav.getByRole("button", { name: "Next day" })).toBeDisabled();

  await nav.getByRole("link", { name: "Previous day" }).click();
  await expect(heading).toHaveText("Yesterday");
  await nav.getByRole("link", { name: "Previous day" }).click();
  await expect(heading).not.toHaveText(/Today|Yesterday/);

  await nav.getByRole("link", { name: "Next day" }).click();
  await expect(heading).toHaveText("Yesterday");
  await nav.getByRole("link", { name: "Next day" }).click();
  await expect(heading).toHaveText("Today");
  await expect(page).toHaveURL(/\/today$/);

  await nav.getByRole("link", { name: "Previous day" }).click();
  await expect(heading).toHaveText("Yesterday");
  await nav.getByRole("link", { name: "Today" }).click();
  await expect(heading).toHaveText("Today");
});

test("connecting an integration checks the details before saving", async ({ page }) => {
  await page.goto("/settings");
  const card = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Integrations" }) });
  await expect(card.getByText("Pull requests you open, merge and review")).toBeVisible();

  await card.getByRole("button", { name: "Connect", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Connect GitHub" });
  await dialog.getByLabel("Personal access token").fill("too-short");
  await dialog.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText("That doesn't look like a GitHub token");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  await card.getByRole("button", { name: "Connect", exact: true }).last().click();
  const jira = page.getByRole("dialog", { name: "Connect Jira" });
  await jira.getByLabel("Jira site").fill("jira.internal.example.com");
  await jira.getByLabel("Atlassian email").fill("ada@example.com");
  await jira.getByLabel("API token").fill("not-a-real-token");
  await jira.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(jira.getByRole("alert")).toHaveText(
    "Use your Jira Cloud address, like acme.atlassian.net.",
  );
});

test("search, filter, edit and delete with undo on the timeline", async ({ page }) => {
  await logEntry(page, "Fixed pagination bug in the invoices API");
  await logEntry(page, "Sprint planning, picked up three tickets");
  await logEntry(page, "Waiting on staging DB credentials !blocker");

  await page.goto("/timeline");
  await expect(page.getByRole("heading", { name: "Timeline" })).toBeVisible();

  await page.locator("body").press("/");
  const search = page.getByRole("searchbox", { name: "Search entries" });
  await expect(search).toBeFocused();
  await search.fill("pagination");
  await expect(page.getByText("Sprint planning, picked up three tickets")).toHaveCount(0);
  await expect(page.getByText("Fixed pagination bug in the invoices API")).toBeVisible();
  await search.fill("");
  await expect(page.getByText("Sprint planning, picked up three tickets")).toBeVisible();

  await page.getByRole("button", { name: "Blockers only" }).click();
  await expect(page.getByText("Fixed pagination bug in the invoices API")).toHaveCount(0);
  await page.getByRole("button", { name: "All", exact: true }).click();

  const row = page.locator("[data-entry-id]").filter({ hasText: "Sprint planning" });
  await row.hover();
  await row.getByRole("button", { name: "Edit entry" }).click();
  const edit = page.getByRole("textbox", { name: "Edit entry" });
  await expect(edit).toHaveValue("Sprint planning, picked up three tickets");
  await edit.fill("Sprint planning, picked up four tickets");
  await edit.press("Enter");
  await expect(page.getByText("Sprint planning, picked up four tickets")).toBeVisible();

  const edited = page.locator("[data-entry-id]").filter({ hasText: "four tickets" });
  await edited.hover();
  await edited.getByRole("button", { name: "Delete entry" }).click();
  await expect(page.getByText("Sprint planning, picked up four tickets")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Sprint planning, picked up four tickets")).toBeVisible();
});

test("settings autosave and persist", async ({ page }) => {
  await page.goto("/settings");
  await page
    .getByRole("group", { name: "Default standup format" })
    .getByRole("button", { name: "Bullets" })
    .click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.reload();
  await expect(
    page
      .getByRole("group", { name: "Default standup format" })
      .getByRole("button", { name: "Bullets" }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("an empty range shows the empty state", async ({ page }) => {
  await page.goto("/generate?type=appraisal");
  await page.getByRole("button", { name: /Jul – Sep|Q\d/ }).click();
  await page.getByRole("button", { name: /Last quarter/ }).click();
  await page.getByRole("button", { name: /^Generate/ }).click();
  await expect(page.getByText(/^No entries from/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Log an entry" })).toBeVisible();
});

test("a blocker stays open across days until it's resolved", async ({ page }) => {
  const nav = page.getByRole("navigation", { name: "Change day" });
  await nav.getByRole("link", { name: "Previous day" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Yesterday");
  await logEntry(page, "Waiting on API keys from the payments team !blocker");

  await nav.getByRole("link", { name: "Today" }).click();
  const open = page.getByRole("region", { name: "1 open blocker" });
  await expect(
    open.getByText("Waiting on API keys from the payments team", { exact: true }),
  ).toBeVisible();
  await expect(open.getByText("since yesterday")).toBeVisible();

  // An open blocker is in the standup even with nothing logged today.
  await page.goto("/generate?type=standup");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  const output = page.getByRole("textbox", { name: "Generated standup update, editable" });
  await expect(output).toContainText("Waiting on API keys from the payments team");
  await expect(output).not.toContainText("(unblocked)");

  await page.goto("/today");
  await open.getByRole("button", { name: /^Resolve/ }).click();
  await expect(page.getByText("Blocker resolved")).toBeVisible();
  await expect(open).toBeHidden();
  await page.reload();
  await expect(page.getByRole("region", { name: /open blocker/ })).toHaveCount(0);

  await page.goto("/timeline");
  const row = page.locator("[data-entry-id]").filter({ hasText: "Waiting on API keys" });
  await expect(row.getByText("Resolved", { exact: true })).toBeVisible();

  // Once resolved it reads as progress, under Today.
  await page.goto("/generate?type=standup");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(output).toContainText("Waiting on API keys from the payments team (unblocked)");
  await expect(output).toContainText("None");
});

test("the morning standup is drafted on its own and ready to copy", async ({ page }) => {
  const day = new Date().getUTCDay();
  test.skip(day === 0 || day === 6, "The auto-standup only runs on weekdays.");

  await page.goto("/settings");
  const card = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Morning standup" }),
  });
  await card.getByLabel("Draft my standup each weekday").selectOption("00:00");
  await card.getByRole("switch", { name: "Morning standup off" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Add webhook" })).toBeVisible();

  await page.goto("/today");
  await logEntry(page, "Shipped the invoices export");
  await page.reload();
  const aside = page.getByRole("complementary", { name: "Day at a glance" });
  await expect(aside.getByText(/^Drafted for you at \d{2}:\d{2}$/)).toBeVisible();
  await aside.getByRole("button", { name: "Copy standup" }).click();
  await expect(page.getByText("Standup copied to clipboard")).toBeVisible();

  await page.goto("/history");
  await expect(
    page.getByRole("listitem").getByRole("link", { name: /^Standup.*drafted for you/ }),
  ).toBeVisible();
});
