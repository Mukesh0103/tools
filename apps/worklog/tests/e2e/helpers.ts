import { expect, type Page } from "@playwright/test";
import { TEST_LOGIN_SECRET } from "../../playwright.config";

/**
 * Signs in as a brand-new account through the test-login provider, so each test
 * starts from an empty log and a retry never trips over data an earlier attempt left.
 */
export async function signInAsNewUser(page: Page, label = "e2e") {
  await page.context().clearCookies();
  await page.goto("/login");
  const form = page.getByTestId("test-login");
  await form.getByLabel("Test email").fill(`${label}-${crypto.randomUUID()}@worklog.test`);
  await form.getByLabel("Test secret").fill(TEST_LOGIN_SECRET);
  await form.getByRole("button", { name: "Test sign in" }).click();
  await page.waitForURL("**/today");
  await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
}

/** Types a line into the entry box and waits until the server has saved it. */
export async function logEntry(page: Page, text: string) {
  const input = page.getByRole("textbox", { name: "New entry" });
  await input.fill(text);
  await input.press("Enter");
  await expect(input).toHaveValue("");
  // The row shows up optimistically. Wait for "Saved", which only appears once the
  // server confirms, so a reload right after can't beat the insert.
  const row = page.locator("[data-entry-id]").filter({ hasText: text.replace(/\s*!blocker$/, "") });
  await expect(row.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
}
