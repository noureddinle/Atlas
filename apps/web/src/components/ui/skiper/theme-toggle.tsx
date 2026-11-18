"use client";

/**
 * Theme toggle: switching light/dark reveals the new theme as a circle growing out of
 * the control you used (View Transitions API), plus the half-moon toggle button.
 * Adapted from Skiper UI · skiper26 "Theme toggle btn" (concept by rudrodip,
 * https://github.com/rudrodip/theme-toggle-effect).
 *
 * Changes for Mizan: the circle starts where you clicked (not a fixed corner), the
 * keyframes live in globals.css instead of an injected <style>, colours follow the
 * design tokens, and browsers without view transitions or users who prefer reduced
 * motion get an instant switch.
 *
 * License & Usage (Skiper UI):
 * - Free to use and modify in both personal and commercial projects.
 * - Attribution to Skiper UI is required when using the free version.
 * - No attribution required with Skiper UI Pro.
 * Author: @gurvinder-singh02 · https://gxuri.me · https://skiper-ui.com
 */
import { motion } from "framer-motion";
import { useTheme } from "next-themes";
import * as React from "react";
import { flushSync } from "react-dom";
import { useMotionOk } from "@/components/app/providers";
import { cn } from "@/lib/utils";

export type ThemeChoice = "light" | "dark" | "system";

type Origin = { x: number; y: number } | HTMLElement | null | undefined;

function point(origin: Origin) {
  if (!origin) return { x: innerWidth / 2, y: innerHeight / 2 };
  if (origin instanceof HTMLElement) {
    const r = origin.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  return origin;
}

/** setTheme with the circular reveal. Pass where the change came from. */
export function useThemeTransition() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const motionOk = useMotionOk();

  const change = React.useCallback(
    (next: ThemeChoice, origin?: Origin) => {
      const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
      if (!motionOk || !doc.startViewTransition) {
        setTheme(next);
        return;
      }
      const { x, y } = point(origin);
      const root = document.documentElement;
      root.style.setProperty("--tt-x", `${x}px`);
      root.style.setProperty("--tt-y", `${y}px`);
      root.dataset.themeReveal = "";
      const t = doc.startViewTransition(() => flushSync(() => setTheme(next))) as { finished?: Promise<void> };
      void t?.finished?.finally(() => delete root.dataset.themeReveal);
    },
    [motionOk, setTheme],
  );

  return { theme: (theme ?? "light") as ThemeChoice, isDark: resolvedTheme === "dark", change };
}

/** The half-moon toggle from Skiper, flipping between light and dark. */
export function ThemeToggleButton({ className, label }: { className?: string; label: string }) {
  const { isDark, change } = useThemeTransition();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const dark = mounted && isDark;
  const spin = { ease: [0.65, 0, 0.35, 1] as const, duration: 0.5 };

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={dark}
      onClick={(e) => change(dark ? "light" : "dark", e.currentTarget)}
      className={cn(
        "grid size-[22px] shrink-0 cursor-pointer place-items-center rounded-full text-fg outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <svg viewBox="0 0 240 240" className="size-full" aria-hidden>
        <motion.g initial={false} animate={{ rotate: dark ? -180 : 0 }} transition={spin} style={{ originX: "50%", originY: "50%" }}>
          <path d="M120 67.5C149.25 67.5 172.5 90.75 172.5 120C172.5 149.25 149.25 172.5 120 172.5" fill="var(--bg)" />
          <path d="M120 67.5C90.75 67.5 67.5 90.75 67.5 120C67.5 149.25 90.75 172.5 120 172.5" fill="currentColor" />
        </motion.g>
        <motion.path
          initial={false}
          animate={{ rotate: dark ? 180 : 0 }}
          transition={spin}
          style={{ originX: "50%", originY: "50%" }}
          d="M120 3.75C55.5 3.75 3.75 55.5 3.75 120C3.75 184.5 55.5 236.25 120 236.25C184.5 236.25 236.25 184.5 236.25 120C236.25 55.5 184.5 3.75 120 3.75ZM120 214.5V172.5C90.75 172.5 67.5 149.25 67.5 120C67.5 90.75 90.75 67.5 120 67.5V25.5C172.5 25.5 214.5 67.5 214.5 120C214.5 172.5 172.5 214.5 120 214.5Z"
          fill="currentColor"
        />
      </svg>
    </button>
  );
}
