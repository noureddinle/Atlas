"use client";

import { ThemeProvider } from "next-themes";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { Direction } from "radix-ui";
import * as React from "react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/menu";
import type { Mode } from "@/mock/types";

const ModeContext = React.createContext<{ mode: Mode; setMode: (m: Mode) => void }>({
  mode: "test",
  setMode: () => {},
});

export const useMode = () => React.useContext(ModeContext);

const MotionContext = React.createContext(false);
/** True once we've seen animations actually run here (not frozen, not reduced motion). */
export const useMotionOk = () => React.useContext(MotionContext);

function MotionProbe({ children }: { children: React.ReactNode }) {
  const [ok, setOk] = React.useState(false);
  React.useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = document.createElement("div");
    el.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none";
    document.body.appendChild(el);
    let anim: Animation | undefined;
    try {
      anim = el.animate([{ opacity: 0 }, { opacity: 0.01 }], { duration: 60 });
    } catch {}
    const id = setTimeout(() => {
      const ran = anim?.playState === "finished" || (Number(anim?.currentTime) || 0) > 0;
      el.remove();
      if (ran) {
        document.documentElement.classList.add("motion-ok");
        setOk(true);
      }
    }, 250);
    return () => {
      clearTimeout(id);
      el.remove();
    };
  }, []);
  return <MotionContext.Provider value={ok}>{children}</MotionContext.Provider>;
}

function ModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = React.useState<Mode>("test");
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem("mizan-mode");
      if (saved === "live" || saved === "test") setModeState(saved);
    } catch {}
  }, []);
  const setMode = React.useCallback((m: Mode) => {
    setModeState(m);
    try {
      localStorage.setItem("mizan-mode", m);
    } catch {}
  }, []);
  const value = React.useMemo(() => ({ mode, setMode }), [mode, setMode]);
  return <ModeContext.Provider value={value}>{children}</ModeContext.Provider>;
}

/** UI-only providers. The QueryClient comes from the app's AppProviders (src/app/providers.tsx). */
export function Providers({ children, dir }: { children: React.ReactNode; dir: "ltr" | "rtl" }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" storageKey="mizan-theme" enableSystem disableTransitionOnChange>
        <NuqsAdapter>
          <Direction.Provider dir={dir}>
            <TooltipProvider delayDuration={400} skipDelayDuration={200}>
              <MotionProbe>
                <ModeProvider>{children}</ModeProvider>
              </MotionProbe>
              <Toaster dir={dir} />
            </TooltipProvider>
          </Direction.Provider>
        </NuqsAdapter>
    </ThemeProvider>
  );
}
