import { describe, expect, it } from "vitest";
import { jiraStatusTone, statusParts } from "@/lib/integrations/status-tone";

describe("statusParts", () => {
  it.each([
    ["Merged - PAY-7 - Add Okta SSO #12", "Merged", "merged"],
    ["Opened - Add Okta SSO #12", "Opened", "open"],
    ["Closed - Spike #3", "Closed", "closed"],
    ["Reviewed - Fix retry #45", "Reviewed", "reviewed"],
    ["Changes requested - Fix retry #45", "Changes requested", "reviewed"],
    ["Approved - Fix retry #45", "Approved", "approved"],
  ])("GitHub: %s", (text, word, tone) => {
    expect(statusParts("github", text)).toEqual({
      before: "",
      word,
      tone,
      after: text.slice(word.length),
    });
  });

  it("Confluence: Published like Merged, Updated like Opened", () => {
    expect(statusParts("confluence", "Published page in Payments: 01/12/2026")).toMatchObject({
      word: "Published",
      tone: "merged",
      after: " page in Payments: 01/12/2026",
    });
    expect(statusParts("confluence", "Updated blog post: Q4 wins")?.tone).toBe("open");
  });

  it("Jira: colours the status a ticket moved to, and Completed", () => {
    expect(statusParts("jira", "Moved PAYM-7 to Staging: Retry: failed payouts")).toEqual({
      before: "Moved PAYM-7 to ",
      word: "Staging",
      tone: "approved",
      after: ": Retry: failed payouts",
    });
    expect(statusParts("jira", "Completed PAYM-7: Retry failed payouts")).toMatchObject({
      word: "Completed",
      tone: "merged",
    });
  });

  it("leaves lines that don't follow the format alone", () => {
    expect(statusParts("jira", "Paired with Ravi on PAYM-7")).toBeNull();
    expect(statusParts("jira", "Completed the retro notes")).toBeNull();
    expect(statusParts("confluence", "Wrote the spike page")).toBeNull();
    expect(statusParts("github", "Merged the hotfix by hand")).toBeNull();
  });
});

describe("jiraStatusTone", () => {
  it.each([
    ["Open", "open"],
    ["In Progress", "open"],
    ["Development - WIP", "open"],
    ["To Do", "reviewed"],
    ["Todo", "reviewed"],
    ["To_Do", "reviewed"],
    ["In Review", "reviewed"],
    ["Awaiting Customer Details", "reviewed"],
    ["Testing Failed (Staging)", "reviewed"],
    ["Staging", "approved"],
    ["Testing", "approved"],
    ["Fixed In Staging", "approved"],
    ["Live", "merged"],
    ["Done", "merged"],
  ])("%s → %s", (name, tone) => {
    expect(jiraStatusTone(name)).toBe(tone);
  });
});
