/**
 * The status word on an imported line, and the colour it gets on Today and the
 * Timeline. Every source follows one pattern, from GitHub's pull request flow:
 *
 *   open      green    Opened · Updated (Confluence) · Open, In Progress (Jira)
 *   reviewed  orange   Reviewed, Changes requested · To Do, In review (Jira)
 *   approved  blue     Approved · Staging, Testing (Jira)
 *   merged    purple   Merged · Published (Confluence) · Completed, Live (Jira)
 *   closed    red      Closed without merging
 *
 * Read from the entry's text, so it also works on lines imported before colours
 * existed. Edited lines that no longer start the same way just go uncoloured.
 * Pure, so client and server share it.
 */
import type { IntegrationProviderId } from "./types";
import { splitStatus, type LineStatus } from "./pr-line";

export type StatusTone = "open" | "reviewed" | "approved" | "merged" | "closed";

export type StatusParts = { before: string; word: string; tone: StatusTone; after: string };

const GITHUB_TONES: Record<LineStatus, StatusTone> = {
  Opened: "open",
  Merged: "merged",
  Closed: "closed",
  Reviewed: "reviewed",
  "Changes requested": "reviewed",
  Approved: "approved",
};

const CONFLUENCE = /^(Published|Updated)(?= )/;

// "Completed PAY-7: …" for any done status; "Moved PAY-7 to Staging: …" otherwise.
const JIRA_DONE = /^Completed(?= [A-Z][A-Z0-9_]+-\d+:)/;
const JIRA_MOVED = /^(Moved [A-Z][A-Z0-9_]+-\d+ to )(.+?)(?=: )/;

/** A Jira status name's stage. Boards name statuses freely, so this goes by the words in it. */
export function jiraStatusTone(name: string): StatusTone {
  const s = name.toLowerCase();
  if (/\b(done|completed?|closed|resolved|released|shipped|live)\b/.test(s)) return "merged";
  // Before the staging check, so "Testing Failed (Staging)" reads as needing attention.
  if (
    /\b(to[ _-]?do|backlog|review|reopen\w*|awaiting|waiting|blocked|validation|failed)\b/.test(s)
  )
    return "reviewed";
  if (/\b(staging|testing|qa|uat|verif\w*|fixed)\b/.test(s)) return "approved";
  return "open";
}

export function statusParts(source: IntegrationProviderId, text: string): StatusParts | null {
  if (source === "github") {
    const parts = splitStatus(text);
    if (!parts) return null;
    return { before: "", word: parts.status, tone: GITHUB_TONES[parts.status], after: parts.rest };
  }
  if (source === "confluence") {
    const match = CONFLUENCE.exec(text);
    if (!match) return null;
    const word = match[1]!;
    return {
      before: "",
      word,
      tone: word === "Published" ? "merged" : "open",
      after: text.slice(word.length),
    };
  }
  if (JIRA_DONE.test(text)) {
    return { before: "", word: "Completed", tone: "merged", after: text.slice("Completed".length) };
  }
  const moved = JIRA_MOVED.exec(text);
  if (!moved) return null;
  const [, before, word] = moved as unknown as [string, string, string];
  return {
    before,
    word,
    tone: jiraStatusTone(word),
    after: text.slice(before.length + word.length),
  };
}
