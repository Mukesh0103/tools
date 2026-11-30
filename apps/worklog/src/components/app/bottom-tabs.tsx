"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { NAV_ITEMS, isActive } from "./nav-items";

export function BottomTabs() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-surface-solid/80 px-1.5 pb-[max(env(safe-area-inset-bottom),8px)] backdrop-blur-xl md:hidden"
    >
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const on = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground",
              on && "text-foreground",
            )}
          >
            <span
              className={cn(
                "grid h-7 w-[52px] place-items-center rounded-full transition-colors",
                on && "bg-primary text-primary-foreground shadow-glow",
              )}
            >
              <Icon className="size-5" strokeWidth={on ? 1.9 : 1.75} aria-hidden />
            </span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
