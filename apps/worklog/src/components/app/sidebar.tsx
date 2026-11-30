"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/ui/logo";
import { cn } from "@/lib/utils";
import { NAV_ITEMS, isActive } from "./nav-items";

export type ShellUser = { name: string; timezone: string; initial: string };

export function Avatar({ user, size = 32 }: { user: ShellUser; size?: number }) {
  return (
    <div
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full bg-avatar font-semibold text-avatar-foreground shadow-[0_0_0_1px_var(--border-strong),0_0_0_3px_var(--background),0_0_0_4px_var(--primary-soft-border)]"
      style={{ width: size, height: size, fontSize: size * 0.41 }}
    >
      {user.initial}
    </div>
  );
}

const SHORTCUTS: { label: string; keys: string[] }[] = [
  { label: "New entry", keys: ["N"] },
  { label: "Search", keys: ["/"] },
  { label: "Weekly", keys: ["G", "W"] },
  { label: "Appraisal", keys: ["G", "A"] },
];

export function Sidebar({ user }: { user: ShellUser }) {
  const pathname = usePathname();

  function newEntry(event: React.MouseEvent) {
    const input = document.getElementById("entry-input");
    // Already on a day page: jump to the input rather than navigate.
    if (input) {
      event.preventDefault();
      input.focus();
    }
  }

  return (
    <nav
      aria-label="Main"
      className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col gap-6 border-r border-border px-3.5 py-5 md:flex"
    >
      <Link href="/today" className="flex h-8 items-center px-2" aria-label="Worklog, today">
        <Logo />
      </Link>

      <Link
        href="/today"
        onClick={newEntry}
        className="flex h-10 items-center justify-between rounded-[10px] bg-primary pr-2.5 pl-3 text-sm font-semibold text-primary-foreground shadow-glow transition-colors hover:bg-primary-hover"
      >
        <span className="flex items-center gap-2">
          <Plus className="size-4" strokeWidth={2.25} aria-hidden />
          New entry
        </span>
        <span
          className="min-w-5 rounded-[5px] border border-b-2 border-current/30 px-1.5 text-center font-mono text-[11px] leading-[17px] font-medium opacity-70"
          aria-hidden
        >
          N
        </span>
      </Link>

      <div className="flex flex-col gap-0.5">
        <span className="px-2.5 pb-2 eyebrow">Workspace</span>
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const on = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              className={cn(
                "flex h-[38px] items-center gap-2.5 rounded-[10px] border border-transparent px-2.5 text-sm font-medium text-subtle-foreground transition-colors hover:bg-hover hover:text-foreground",
                on && "border-border bg-surface text-foreground backdrop-blur-xl hover:bg-surface",
              )}
            >
              <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
              <span className="grow">{label}</span>
              {on ? (
                <span
                  aria-hidden
                  className="size-1.5 rounded-full bg-primary shadow-[0_0_10px_2px_var(--primary)]"
                />
              ) : null}
            </Link>
          );
        })}
      </div>

      <div className="mt-auto flex flex-col gap-2.5 rounded-2xl border border-border p-3.5">
        <span className="eyebrow">Shortcuts</span>
        {SHORTCUTS.map(({ label, keys }) => (
          <div
            key={label}
            className="flex items-center justify-between text-[13px] text-subtle-foreground"
          >
            {label}
            <span className="flex gap-1">
              {keys.map((k) => (
                <kbd key={k} className="kbd">
                  {k}
                </kbd>
              ))}
            </span>
          </div>
        ))}
      </div>

      <Link
        href="/settings"
        className="flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-hover"
      >
        <Avatar user={user} />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-[13px] font-semibold">{user.name}</span>
          <span className="truncate font-mono text-[11px] text-muted-foreground">
            {user.timezone}
          </span>
        </div>
      </Link>
    </nav>
  );
}
