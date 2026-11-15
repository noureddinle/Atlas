import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../styles.css";
import { AppProviders } from "./providers";

export const metadata: Metadata = {
  title: "Software",
  referrer: "no-referrer",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
