import { cn } from "@/lib/utils";

export function LogoMark({ size = 26, className }: { size?: number; className?: string }) {
  const pad = Math.round(size / 4.3);
  return (
    <div
      aria-hidden
      className={cn(
        "flex shrink-0 flex-col justify-center gap-[3px] rounded-lg bg-logo shadow-glow",
        className,
      )}
      style={{ width: size, height: size, padding: `0 ${pad}px` }}
    >
      <div className="h-0.5 rounded-[1px] bg-logo-line" />
      <div className="h-0.5 rounded-[1px] bg-logo-accent opacity-55" style={{ width: size / 3 }} />
      <div className="h-0.5 rounded-[1px] bg-logo-line" style={{ width: (size * 5) / 12 }} />
    </div>
  );
}

export function Logo({ size = 26, className }: { size?: number; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      <span className="font-display text-lg font-bold tracking-[-0.02em]">Worklog</span>
    </div>
  );
}
