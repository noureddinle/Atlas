"use client";

import * as React from "react";

const subscribe = () => () => {};

/**
 * Renders children only in the browser, after hydration. Screens read query data that the
 * layout (sidebar counts, top bar) may already have cached before the page hydrates, so a
 * server render would not match. The server sends the frame; the screen fills in right after.
 */
export function ClientOnly({ children, fallback = null }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  const ready = React.useSyncExternalStore(subscribe, () => true, () => false);
  return ready ? children : fallback;
}
