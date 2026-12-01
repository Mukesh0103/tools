"use client";

import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { track } from "@/lib/analytics";
import type { EntryView } from "@/lib/entry-view";
import { parseEntry } from "@/lib/parse-entry";
import { announceEntryLogged } from "@/lib/reminder";
import {
  createEntry,
  deleteEntry,
  resolveBlocker,
  restoreEntry,
  updateEntry,
} from "@/server/actions/entries";

type Action =
  | { type: "add"; entry: EntryView }
  | { type: "update"; entry: EntryView }
  | { type: "remove"; id: string };

export type SubmitResult = { ok: true } | { ok: false; error: string };

function reducer(state: EntryView[], action: Action): EntryView[] {
  switch (action.type) {
    case "add":
      return [action.entry, ...state.filter((e) => e.id !== action.entry.id)];
    case "update":
      return state.map((e) => (e.id === action.entry.id ? action.entry : e));
    case "remove":
      return state.filter((e) => e.id !== action.id);
  }
}

function localTime(d: Date) {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const NETWORK_ERROR = "Couldn't save. Your text is still here.";

/**
 * Optimistic create, update and delete for a list of entries. The server
 * re-renders the list through revalidatePath, and once that lands the
 * optimistic layer drops away.
 */
export function useEntryMutations(entries: EntryView[]) {
  const [items, apply] = useOptimistic(entries, reducer);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  /**
   * `pinDate: false` lets the server choose the day. Today uses it, so a tab left
   * open past midnight files new work under the new day, not the one on screen.
   */
  function add(raw: string, entryDate: string, { pinDate = true } = {}): Promise<SubmitResult> {
    const parsed = parseEntry(raw);
    const id = crypto.randomUUID();
    const now = new Date();
    const entry: EntryView = {
      id,
      entryDate,
      ...parsed,
      createdAt: now.toISOString(),
      time: localTime(now),
      source: "manual",
      externalId: null,
      url: null,
      resolvedAt: null,
    };
    return new Promise((resolve) => {
      startTransition(async () => {
        apply({ type: "add", entry });
        try {
          const res = await createEntry({ raw, id, ...(pinDate ? { entryDate } : {}) });
          if (res.ok) {
            setFreshId(id);
            announceEntryLogged(res.data.entryDate);
            track("entry_created", { blocker: parsed.isBlocker });
            resolve({ ok: true });
          } else {
            track("entry_failed");
            resolve({ ok: false, error: res.error });
          }
        } catch {
          track("entry_failed");
          resolve({ ok: false, error: NETWORK_ERROR });
        }
      });
    });
  }

  function update(original: EntryView, raw: string): Promise<SubmitResult> {
    const parsed = parseEntry(raw);
    return new Promise((resolve) => {
      startTransition(async () => {
        apply({ type: "update", entry: { ...original, ...parsed } });
        try {
          const res = await updateEntry({ id: original.id, raw });
          if (!res.ok) toast.error(res.error);
          resolve(res.ok ? { ok: true } : { ok: false, error: res.error });
        } catch {
          toast.error("Couldn't save that edit.");
          resolve({ ok: false, error: "Couldn't save that edit." });
        }
      });
    });
  }

  function remove(entry: EntryView) {
    startTransition(async () => {
      apply({ type: "remove", id: entry.id });
      try {
        const res = await deleteEntry({ id: entry.id });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast("Entry deleted", {
          description: res.data.externalId ? "It won’t be imported again." : undefined,
          action: {
            label: "Undo",
            onClick: () => {
              void restoreEntry({ ...res.data, createdAt: res.data.createdAt }).then((r) => {
                if (!r.ok) toast.error(r.error);
              });
            },
          },
        });
      } catch {
        toast.error("Couldn't delete that entry.");
      }
    });
  }

  function resolve(entry: EntryView, resolved: boolean) {
    startTransition(async () => {
      apply({
        type: "update",
        entry: { ...entry, resolvedAt: resolved ? new Date().toISOString() : null },
      });
      const res = await toggleBlocker(entry, resolved);
      if (!res.ok) toast.error(res.error);
    });
  }

  return { items, freshId, add, update, remove, resolve };
}

/**
 * Resolves or reopens a blocker on the server. Resolving offers Undo, since the
 * button sits where a stray tap can hit it.
 */
export async function toggleBlocker(entry: EntryView, resolved: boolean): Promise<SubmitResult> {
  try {
    const res = await resolveBlocker({ id: entry.id, resolved });
    if (!res.ok) return res;
    track(resolved ? "blocker_resolved" : "blocker_reopened");
    if (resolved) {
      toast("Blocker resolved", {
        description: "It won’t be carried into later standups.",
        action: {
          label: "Undo",
          onClick: () => {
            void resolveBlocker({ id: entry.id, resolved: false }).then((r) => {
              if (!r.ok) toast.error(r.error);
            });
          },
        },
      });
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Couldn't update that blocker." };
  }
}
