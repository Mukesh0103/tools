import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-[13px] transition-[color,background-color,border-color,box-shadow] disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "bg-primary font-semibold text-primary-foreground shadow-glow hover:bg-primary-hover",
        ghost:
          "border border-border-strong bg-surface font-medium text-foreground backdrop-blur-xl hover:bg-hover",
        soft: "border border-primary-soft-border bg-primary-soft text-primary-soft-foreground",
        icon: "text-muted-foreground hover:bg-hover hover:text-foreground",
        danger:
          "border border-blocker-border bg-transparent font-medium text-blocker-soft-foreground hover:bg-blocker-soft",
        destructive: "bg-blocker font-semibold text-white hover:opacity-90 dark:text-[#1a0710]",
        link: "h-auto px-0 font-medium text-link hover:text-link-hover",
      },
      size: {
        sm: "h-9 px-3.5",
        md: "h-10 px-4 text-sm",
        lg: "h-12 rounded-xl px-5 text-[15px]",
        icon: "size-9 rounded-[10px] p-0",
        "icon-lg": "size-11 p-0",
      },
    },
    defaultVariants: { variant: "ghost", size: "sm" },
  },
);

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : (type ?? "button")}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
