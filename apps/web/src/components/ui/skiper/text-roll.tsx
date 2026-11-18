"use client";

/**
 * Text roll: on hover the label rolls up and an identical copy rolls in from below,
 * letter by letter. Adapted from Skiper UI · skiper58 "Text roll navigation".
 *
 * Changes for Mizan: sized for UI text (not display type); driven by the parent's hover
 * via variants so the whole row triggers it; scripts that join letters (Arabic) roll
 * as one word so shaping never breaks; no motion when the user prefers reduced motion.
 *
 * License & Usage (Skiper UI):
 * - Free to use and modify in both personal and commercial projects.
 * - Attribution to Skiper UI is required when using the free version.
 * - No attribution required with Skiper UI Pro.
 * Author: @gurvinder-singh02 · https://gxuri.me · https://skiper-ui.com
 */
import { motion, type Variants } from "framer-motion";
import { useMotionOk } from "@/components/app/providers";
import { cn } from "@/lib/utils";

const STAGGER = 0.018;
const JOINED_SCRIPT = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

/** Variant names the parent sets: `initial="rest" whileHover="roll"`. */
export const ROLL_PARENT = { initial: "rest", whileHover: "roll", whileFocus: "roll" } as const;

const out: Variants = { rest: { y: 0 }, roll: { y: "-100%" } };
const into: Variants = { rest: { y: "100%" }, roll: { y: 0 } };

export function TextRoll({
  children,
  className,
  center = false,
}: {
  children: string;
  className?: string;
  center?: boolean;
}) {
  const motionOk = useMotionOk();
  if (!motionOk) return <span className={cn("block truncate", className)}>{children}</span>;

  const units = JOINED_SCRIPT.test(children) ? [children] : Array.from(children);
  const delay = (i: number) =>
    center ? STAGGER * Math.abs(i - (units.length - 1) / 2) : STAGGER * i;
  const row = (variants: Variants) =>
    units.map((u, i) => (
      <motion.span
        key={i}
        variants={variants}
        transition={{ ease: [0.65, 0, 0.35, 1], duration: 0.32, delay: delay(i) }}
        className="inline-block whitespace-pre"
      >
        {u}
      </motion.span>
    ));

  return (
    <span className={cn("relative block overflow-hidden", className)} aria-label={children}>
      <span aria-hidden className="block whitespace-nowrap">
        {row(out)}
      </span>
      <span aria-hidden className="absolute inset-0 whitespace-nowrap">
        {row(into)}
      </span>
    </span>
  );
}
