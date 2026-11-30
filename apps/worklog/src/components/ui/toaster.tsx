"use client";

import { Check } from "lucide-react";
import { Toaster as Sonner } from "sonner";

export function Toaster() {
  return (
    <Sonner
      position="bottom-center"
      offset={24}
      mobileOffset={{ bottom: 96 }}
      duration={2400}
      icons={{ success: <Check className="size-[15px] text-inverse-accent" strokeWidth={2.25} /> }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex min-h-11 items-center gap-2.5 rounded-xl bg-inverse px-4 py-2 text-[13px] font-medium text-inverse-foreground shadow-[0_12px_32px_-8px_rgb(0_0_0/0.45)]",
          actionButton:
            "ml-auto rounded-md px-2 py-1 text-[13px] font-medium text-inverse-accent hover:underline",
          error: "!bg-blocker-soft-foreground !text-white",
        },
      }}
    />
  );
}
