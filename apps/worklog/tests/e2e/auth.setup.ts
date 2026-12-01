import { test as setup } from "@playwright/test";
import { AUTH_FILE } from "../../playwright.config";
import { signInAsNewUser } from "./helpers";

// A signed-in session for the a11y checks, which only read pages.
setup("sign in with the test provider", async ({ page }) => {
  await signInAsNewUser(page, "e2e-a11y");
  await page.context().storageState({ path: AUTH_FILE });
});
