import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EntryItem } from "@/components/entries/entry-item";
import type { EntryView } from "@/lib/entry-view";

function entry(over: Partial<EntryView>): EntryView {
  return {
    id: "3f0b8f5e-6a7c-4d5e-9f10-111213141516",
    entryDate: "2026-10-05",
    text: "Fixed pagination bug",
    isBlocker: false,
    createdAt: "2026-10-05T09:30:00.000Z",
    time: "09:30",
    source: "manual",
    externalId: null,
    url: null,
    resolvedAt: null,
    ...over,
  };
}

const renderItem = (e: EntryView) =>
  render(<EntryItem entry={e} onUpdate={vi.fn()} onDelete={vi.fn()} />);

describe("EntryItem", () => {
  it.each([
    ["Opened", "text-pr-open"],
    ["Merged", "text-pr-merged"],
    ["Closed", "text-pr-closed"],
  ])("colours %s on an imported pull request and links to it", (status, colour) => {
    renderItem(
      entry({
        source: "github",
        text: `${status} - PAY-7 - Add Okta SSO #128`,
        url: "https://github.com/acme/web/pull/128",
      }),
    );
    expect(screen.getByText(status)).toHaveClass(colour);
    expect(screen.getByText(/- PAY-7 - Add Okta SSO #128/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open on GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/acme/web/pull/128",
    );
  });

  it.each([
    ["Reviewed", "text-pr-reviewed"],
    ["Approved", "text-pr-approved"],
  ])("colours %s on a review", (status, colour) => {
    renderItem(
      entry({
        source: "github",
        text: `${status} - Fix retry #45`,
        url: "https://github.com/a/b/pull/45",
      }),
    );
    expect(screen.getByText(status)).toHaveClass(colour);
  });

  it("colours a Jira status inside the line, and Confluence's leading word", () => {
    const { unmount } = renderItem(
      entry({ source: "jira", text: "Moved PAYM-7 to Staging: Retry failed payouts" }),
    );
    expect(screen.getByText("Staging")).toHaveClass("text-pr-approved");
    expect(screen.getByText(/Moved PAYM-7 to/)).toBeInTheDocument();
    unmount();
    renderItem(entry({ source: "confluence", text: "Published page in Payments: Spike" }));
    expect(screen.getByText("Published")).toHaveClass("text-pr-merged");
  });

  it("never colours a typed entry, even one that starts with a status word", () => {
    renderItem(entry({ text: "Merged - the hotfix by hand" }));
    expect(screen.getByText("Merged - the hotfix by hand")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("EntryItem blockers", () => {
  it("offers Resolve on an open blocker and Reopen on a resolved one", async () => {
    const onResolve = vi.fn();
    const open = entry({ text: "Waiting on DB creds", isBlocker: true });
    const { rerender } = render(
      <EntryItem entry={open} onUpdate={vi.fn()} onDelete={vi.fn()} onResolve={onResolve} />,
    );
    expect(screen.getByText("Blocker")).toBeInTheDocument();
    screen.getByRole("button", { name: "Resolve blocker" }).click();
    expect(onResolve).toHaveBeenCalledWith(open, true);

    const resolved = { ...open, resolvedAt: "2026-10-06T10:00:00.000Z" };
    rerender(
      <EntryItem entry={resolved} onUpdate={vi.fn()} onDelete={vi.fn()} onResolve={onResolve} />,
    );
    expect(screen.getByText("Resolved")).toBeInTheDocument();
    expect(screen.queryByText("Blocker")).not.toBeInTheDocument();
    screen.getByRole("button", { name: "Reopen blocker" }).click();
    expect(onResolve).toHaveBeenLastCalledWith(resolved, false);
  });

  it("has no resolve button on lines that aren't blockers", () => {
    render(
      <EntryItem entry={entry({})} onUpdate={vi.fn()} onDelete={vi.fn()} onResolve={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: /blocker/ })).not.toBeInTheDocument();
  });
});
