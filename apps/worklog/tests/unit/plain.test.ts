import { describe, expect, it } from "vitest";
import { sectionHeadings } from "@/lib/generate/output";
import { buildOutput, type OutputInput } from "@/lib/generate/plain";
import { inRange, loadFixture } from "@tests/fixtures/load";

function input(
  name: Parameters<typeof loadFixture>[0],
  range: { start: string; end: string },
  overrides: Partial<OutputInput> = {},
): OutputInput {
  const f = loadFixture(name);
  return {
    entries: inRange(f.entries, range),
    range,
    format: "ytb",
    ...overrides,
  };
}

describe("plain standup", () => {
  const range = { start: "2026-09-28", end: "2026-09-29" };

  it("lists entries as written under Yesterday, Today and Blockers", () => {
    const text = buildOutput("standup", input("typical-week", range));
    expect(sectionHeadings(text)).toEqual(["Yesterday", "Today", "Blockers"]);
    expect(text).toBe(
      [
        "**Yesterday**",
        "– Wrote RFC draft for usage-based pricing",
        "– Paired with Ravi on flaky checkout tests",
        "– Shipped CSV export for invoice reports",
        "",
        "**Today**",
        "– Sprint planning, picked up three tickets",
        "– Fixed pagination bug in the invoices API",
        "– Reviewed Anu’s PR for the export queue",
        "",
        "**Blockers**",
        "– Waiting on staging DB credentials from infra",
      ].join("\n"),
    );
  });

  it("says None rather than inventing a blocker", () => {
    expect(buildOutput("standup", input("no-blockers", range))).toMatch(
      /\*\*Blockers\*\*\n– None$/,
    );
  });

  it("handles a Monday with nothing logged yet", () => {
    const text = buildOutput(
      "standup",
      input("monday-after-weekend", { start: "2026-09-25", end: "2026-09-28" }),
    );
    expect(text).toContain("**Today**\n– Nothing logged yet today");
    expect(text).toContain("**Blockers**\n– Waiting on legal review of the new refund policy copy");
  });

  it("supports the bullets and paragraph formats", () => {
    const bullets = buildOutput("standup", input("no-blockers", range, { format: "bullets" }));
    expect(bullets.split("\n").every((l) => l.startsWith("– "))).toBe(true);
    expect(bullets).toContain("– Blocker: none");
    const paragraph = buildOutput("standup", input("typical-week", range, { format: "paragraph" }));
    expect(paragraph).not.toContain("\n");
    expect(paragraph).toMatch(
      /^Yesterday: .+ Today: .+ Blocked on: Waiting on staging DB credentials from infra\.$/,
    );
  });
});

describe("plain weekly and appraisal", () => {
  const week = { start: "2026-09-23", end: "2026-09-29" };

  it("groups the week by day, oldest first", () => {
    const text = buildOutput("weekly", input("typical-week", week));
    expect(sectionHeadings(text)).toEqual(["Fri 25 Sep", "Mon 28 Sep", "Tue 29 Sep"]);
    expect(text).toContain("– Blocked: CI runners out of disk, builds queued for 2 hours");
  });

  it("fills the four appraisal sections and leaves placeholders instead of inventing impact", () => {
    const text = buildOutput(
      "appraisal",
      input("typical-week", { start: "2026-07-01", end: "2026-09-30" }),
    );
    expect(sectionHeadings(text)).toEqual(["Accomplishments", "Impact", "Skills", "Collaboration"]);
    expect(text).toContain("– [Add the outcome: tickets closed, time saved, customers unblocked]");
    expect(text).toContain("– Paired with Ravi on flaky checkout tests (28 Sep)");
    expect(text).toContain("– Shipped CSV export for invoice reports (28 Sep)");
    expect(text).not.toContain("Waiting on staging DB credentials");
  });
});

describe("blockers over time", () => {
  const range = { start: "2026-09-28", end: "2026-09-29" };
  const standup = (entries: OutputInput["entries"], format: OutputInput["format"] = "ytb") =>
    buildOutput("standup", { entries, range, format });

  it("carries an open blocker from before the range, saying since when", () => {
    const text = standup([
      { date: "2026-09-24", text: "Waiting on DB creds", isBlocker: true, resolvedOn: null },
      { date: "2026-09-29", text: "Shipped CSV export", isBlocker: false },
    ]);
    expect(text).toContain("**Blockers**\n– Waiting on DB creds (since 24 Sep)");
    expect(text).toContain("**Today**\n– Shipped CSV export");
  });

  it("reports a blocker resolved during the range as progress on the day it was resolved", () => {
    const text = standup([
      {
        date: "2026-09-24",
        text: "Waiting on DB creds",
        isBlocker: true,
        resolvedOn: "2026-09-28",
      },
      {
        date: "2026-09-29",
        text: "Card declined on retry",
        isBlocker: true,
        resolvedOn: "2026-09-29",
      },
    ]);
    expect(text).toBe(
      [
        "**Yesterday**",
        "– Waiting on DB creds (unblocked)",
        "",
        "**Today**",
        "– Card declined on retry (unblocked)",
        "",
        "**Blockers**",
        "– None",
      ].join("\n"),
    );
  });

  it("still lists a blocker that was only resolved after the range", () => {
    const text = standup([
      {
        date: "2026-09-28",
        text: "Waiting on DB creds",
        isBlocker: true,
        resolvedOn: "2026-10-02",
      },
    ]);
    expect(text).toContain("**Blockers**\n– Waiting on DB creds");
    expect(text).not.toContain("unblocked");
  });

  it("leaves out a blocker resolved before the range began", () => {
    const text = standup([
      { date: "2026-09-20", text: "Old blocker", isBlocker: true, resolvedOn: "2026-09-22" },
      { date: "2026-09-29", text: "Shipped CSV export", isBlocker: false },
    ]);
    expect(text).not.toContain("Old blocker");
  });

  it("works in the bullets and paragraph formats too", () => {
    const entries = [
      { date: "2026-09-25", text: "Waiting on DB creds", isBlocker: true },
      { date: "2026-09-29", text: "Card declined", isBlocker: true, resolvedOn: "2026-09-29" },
    ];
    expect(standup(entries, "bullets")).toBe(
      ["– Today: Card declined (unblocked)", "– Blocker: Waiting on DB creds (since 25 Sep)"].join(
        "\n",
      ),
    );
    expect(standup(entries, "paragraph")).toBe(
      "Today: Card declined (unblocked). Blocked on: Waiting on DB creds (since 25 Sep).",
    );
  });

  it("says in a weekly summary how long a blocker lasted", () => {
    const text = buildOutput("weekly", {
      entries: [
        {
          date: "2026-09-23",
          text: "Waiting on DB creds",
          isBlocker: true,
          resolvedOn: "2026-09-25",
        },
        { date: "2026-09-24", text: "Flaky CI", isBlocker: true, resolvedOn: "2026-09-24" },
        { date: "2026-09-25", text: "Still blocked", isBlocker: true, resolvedOn: null },
      ],
      range: { start: "2026-09-23", end: "2026-09-29" },
      format: "ytb",
    });
    expect(text).toContain("– Blocked: Waiting on DB creds (unblocked after 2 days)");
    expect(text).toContain("– Blocked: Flaky CI (unblocked the same day)");
    expect(text.endsWith("– Blocked: Still blocked")).toBe(true);
  });
});
