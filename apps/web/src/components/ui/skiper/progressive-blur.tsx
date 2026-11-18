/**
 * Progressive blur: content scrolling under an edge softens into blur and fades out.
 * Adapted from Skiper UI · skiper41 "Progressive Blur" (inspired by devouringdetails.com).
 *
 * Changes for Mizan: the fade colour defaults to the surface token so it works in light
 * and dark, Tailwind class for sizing, and it never takes pointer events or focus.
 *
 * License & Usage (Skiper UI):
 * - Free to use and modify in both personal and commercial projects.
 * - Attribution to Skiper UI is required when using the free version.
 * - No attribution required with Skiper UI Pro.
 * Author: @gurvinder-singh02 · https://gxuri.me · https://skiper-ui.com
 */
import { cn } from "@/lib/utils";

export function ProgressiveBlur({
  position = "bottom",
  className,
  color = "var(--bg)",
  blur = "4px",
}: {
  position?: "top" | "bottom";
  /** height and any extra placement, e.g. "h-10" */
  className?: string;
  /** the surface colour the content fades into */
  color?: string;
  blur?: string;
}) {
  const top = position === "top";
  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute inset-x-0 z-10 select-none", top ? "top-0" : "bottom-0", className)}
      style={{
        background: `linear-gradient(${top ? "to top" : "to bottom"}, transparent, ${color})`,
        maskImage: `linear-gradient(${top ? "to bottom" : "to top"}, #000 50%, transparent)`,
        WebkitMaskImage: `linear-gradient(${top ? "to bottom" : "to top"}, #000 50%, transparent)`,
        backdropFilter: `blur(${blur})`,
        WebkitBackdropFilter: `blur(${blur})`,
      }}
    />
  );
}
