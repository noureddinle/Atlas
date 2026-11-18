"use client";

import * as React from "react";
import { useMotionOk } from "../app/providers";

/** True inside the step that's on screen, false inside the one fading out. */
export const StageActive = React.createContext(true);

// ── Stage: cross-fades steps and eases the height between them ──────────────

export function Stage({
  stepKey,
  dir,
  children,
}: {
  stepKey: string;
  dir: number;
  children: React.ReactNode;
}) {
  const motionOk = useMotionOk();
  const nodes = React.useRef(new Map<string, HTMLDivElement>());
  const [height, setHeight] = React.useState<number | null>(null);
  const [prevKey, setPrevKey] = React.useState(stepKey);
  const [leaving, setLeaving] = React.useState<{
    key: string;
    node: React.ReactNode;
  } | null>(null);
  const lastNode = React.useRef(children);

  // The step that's leaving stays mounted (same key, same state) while it fades out
  if (stepKey !== prevKey) {
    setPrevKey(stepKey);
    setLeaving(motionOk ? { key: prevKey, node: lastNode.current } : null);
  }
  React.useLayoutEffect(() => {
    lastNode.current = children;
  });
  React.useEffect(() => {
    if (!leaving) return;
    const id = setTimeout(() => setLeaving(null), 220);
    return () => clearTimeout(id);
  }, [leaving]);

  // Ease the column to the height of the current step
  React.useLayoutEffect(() => {
    const el = nodes.current.get(stepKey);
    if (!el) return;
    setHeight(el.offsetHeight);
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [stepKey]);

  const style = { "--dx": dir } as React.CSSProperties;
  const items =
    leaving && leaving.key !== stepKey
      ? [leaving, { key: stepKey, node: children }]
      : [{ key: stepKey, node: children }];
  return (
    <div
      className="auth-height relative"
      style={{ height: height ?? undefined }}
    >
      {items.map((it) => {
        const out = it.key !== stepKey;
        return (
          <div
            key={it.key}
            ref={(el) => {
              if (el) nodes.current.set(it.key, el);
              else nodes.current.delete(it.key);
            }}
            aria-hidden={out || undefined}
            inert={out}
            className={
              out
                ? "auth-out pointer-events-none absolute inset-x-0 top-0"
                : "auth-in"
            }
            // The new step starts as the old one is almost gone
            style={
              !out && leaving
                ? ({ ...style, "--auth-delay": "110ms" } as React.CSSProperties)
                : style
            }
          >
            <StageActive.Provider value={!out}>{it.node}</StageActive.Provider>
          </div>
        );
      })}
    </div>
  );
}
