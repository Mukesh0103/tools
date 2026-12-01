import { expect, test } from "@playwright/test";
import { signInAsNewUser } from "./helpers";

test.beforeEach(async ({ page }) => {
  await signInAsNewUser(page, "e2e-mobile");
});

test("today works at 375px with the docked input and bottom tabs", async ({ page }) => {
  const input = page.getByRole("textbox", { name: "New entry" });
  await expect(input).toBeVisible();
  await expect(input).not.toBeFocused();

  await page.getByRole("button", { name: "!blocker" }).click();
  await expect(input).toHaveValue("!blocker ");

  await input.fill("Logged from my phone");
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(
    page.locator("[data-entry-id]").filter({ hasText: "Logged from my phone" }),
  ).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  const tabs = page.getByRole("navigation", { name: "Main" });
  await tabs.getByRole("link", { name: "Generate" }).click();
  await page.waitForURL(/\/generate/);
  await expect(page.getByRole("group", { name: "Output" })).toBeVisible();
  const overflowGenerate = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflowGenerate).toBeLessThanOrEqual(0);
});
