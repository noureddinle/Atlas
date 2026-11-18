"use client";

/**
 * Animated number: digits roll to their new value (odometer style) instead of counting.
 * Adapted from Skiper UI · skiper37 "Animated number", which builds on Number Flow
 * (https://number-flow.barvian.me).
 *
 * Changes for Mizan: formats MAD in the UI language with Latin digits, exposes the
 * currency and cents as CSS parts so big figures can quiet them (see .hero-num in
 * globals.css), and stays still when the user prefers reduced motion.
 *
 * License & Usage (Skiper UI):
 * - Free to use and modify in both personal and commercial projects.
 * - Attribution to Skiper UI is required when using the free version.
 * - No attribution required with Skiper UI Pro.
 * Author: @gurvinder-singh02 · https://gxuri.me · https://skiper-ui.com
 */
import NumberFlow from "@number-flow/react";
import { useMotionOk } from "@/components/app/providers";

const EASE = { duration: 700, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };

/** An amount in minor units (centimes), rolling between values. */
export function AnimatedMoney({ minor, locale }: { minor: number; locale: string }) {
  const motionOk = useMotionOk();
  return (
    <NumberFlow
      value={minor / 100}
      locales={`${locale}-MA-u-nu-latn`}
      format={{ style: "currency", currency: "MAD", minimumFractionDigits: 2, maximumFractionDigits: 2 }}
      animated={motionOk}
      transformTiming={EASE}
      spinTiming={EASE}
      opacityTiming={{ duration: 350, easing: "ease-out" }}
    />
  );
}

/** A plain count (e.g. "3 active cards"), rolling between values. */
export function AnimatedCount({ value, locale }: { value: number; locale: string }) {
  const motionOk = useMotionOk();
  return (
    <NumberFlow
      value={value}
      locales={`${locale}-MA-u-nu-latn`}
      animated={motionOk}
      transformTiming={EASE}
      spinTiming={EASE}
    />
  );
}
