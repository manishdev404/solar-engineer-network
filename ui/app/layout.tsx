import { BRAND } from "@testabc/shared";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: BRAND.network,
  description: BRAND.description,
  // Join links hold a private token, so they must not leak to other sites.
  referrer: "no-referrer",
  robots: { index: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
