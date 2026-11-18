import type { ReactNode } from "react";
import { Shell } from "@/components/app/shell";

// Every merchant screen sits in the Shell: sidebar, top bar, the page sheet and Ask Mizan.
export default function AppLayout({ children }: { children: ReactNode }) {
  return <Shell>{children}</Shell>;
}
