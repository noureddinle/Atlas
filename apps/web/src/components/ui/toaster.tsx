"use client";

// Notifications: Sonner (shadcn/ui's toast), with Mizan's own layout instead of the defaults.
// One grid for every toast: status icon on the title's line, title + description, a quiet
// text action, and a close button that appears on hover. Light/dark and RTL follow the app.
import { useTheme } from "next-themes";
import { Toaster as Sonner } from "sonner";
import { CircleAlert, CircleCheck, CircleX, Loader2, X } from "@/components/ui/icons";

const ICON = "size-[18px]";

export function Toaster({ dir }: { dir: "ltr" | "rtl" }) {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      dir={dir}
      position={dir === "rtl" ? "bottom-left" : "bottom-right"}
      gap={10}
      offset={20}
      closeButton
      style={{ "--width": "372px" } as React.CSSProperties}
      icons={{
        success: <CircleCheck weight="fill" className={`${ICON} text-success`} />,
        error: <CircleX weight="fill" className={`${ICON} text-danger`} />,
        warning: <CircleAlert weight="fill" className={`${ICON} text-warning`} />,
        info: <CircleAlert weight="fill" className={`${ICON} text-info`} />,
        loading: <Loader2 className={`${ICON} animate-spin text-fg-muted`} />,
        close: <X className="size-3" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "group/toast relative flex w-[var(--width)] items-start gap-3 rounded-xl bg-popover py-3 ps-3.5 pe-3 text-[13px] text-fg shadow-pop ring-1 ring-border-strong",
          icon: "mt-px flex size-[18px] shrink-0 items-center justify-center [&>svg]:size-[18px]",
          content: "flex min-w-0 flex-1 flex-col gap-0.5 py-px",
          title: "font-medium leading-[18px] text-fg",
          description: "line-clamp-2 leading-[18px] text-fg-muted",
          actionButton:
            "ms-1 h-[18px] shrink-0 cursor-pointer self-start px-1 text-[13px] font-medium leading-[18px] text-accent outline-none hover:underline focus-visible:underline",
          cancelButton:
            "h-[18px] shrink-0 cursor-pointer self-start px-1 text-[13px] leading-[18px] text-fg-muted outline-none hover:text-fg",
          closeButton:
            "absolute -top-1.5 -start-1.5 grid size-5 cursor-pointer place-items-center rounded-full bg-popover text-fg-muted opacity-0 shadow-pop ring-1 ring-border-strong transition-opacity hover:text-fg focus-visible:opacity-100 group-hover/toast:opacity-100",
        },
      }}
    />
  );
}
