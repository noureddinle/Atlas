/**
 * Bordered tooltip arrow: the tooltip's outline continues around a soft, curved tip.
 * Adapted from Skiper UI · skiper101 "Custom tooltip".
 *
 * Changes for Mizan: colours come from the popover and border tokens (light and dark);
 * used by the app's single Tooltip in components/ui/menu.tsx.
 *
 * License & Usage (Skiper UI):
 * - Free to use and modify in both personal and commercial projects.
 * - Attribution to Skiper UI is required when using the free version.
 * - No attribution required with Skiper UI Pro.
 * Author: @gurvinder-singh02 · https://gxuri.me · https://skiper-ui.com
 */
import type * as React from "react";

/** Classes for the tooltip body that pairs with this arrow. */
export const TOOLTIP_SURFACE =
  "rounded-md bg-popover text-fg outline outline-1 outline-border-strong shadow-pop";

export function TooltipArrowSvg(props: React.ComponentProps<"svg">) {
  return (
    <svg width="20" height="10" viewBox="0 0 20 10" fill="none" className="-mt-px ms-px" {...props}>
      <path
        d="M10.3356 7.39793L15.1924 3.02682C15.9269 2.36577 16.8801 2 17.8683 2H20V0H0V2H1.4651C2.4532 2 3.4064 2.36577 4.1409 3.02682L8.9977 7.39793C9.378 7.7402 9.9553 7.74021 10.3356 7.39793Z"
        fill="var(--popover)"
      />
      <path
        d="M9.6667 6.65461L14.5235 2.28352C15.4416 1.45721 16.6331 1 17.8683 1H20V2H17.8683C16.8801 2 15.9269 2.36577 15.1924 3.02682L10.3356 7.39793C9.9553 7.74021 9.378 7.7402 8.9977 7.39793L4.1409 3.02682C3.4064 2.36577 2.4532 2 1.4651 2H0V1H1.4651C2.7002 1 3.8917 1.45722 4.8099 2.28352L9.6667 6.65461Z"
        fill="var(--border-strong)"
      />
    </svg>
  );
}
