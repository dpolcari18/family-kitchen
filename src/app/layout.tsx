import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Family Kitchen", template: "%s · Family Kitchen" },
  description: "Our family's recipes, in one place.",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection(); // always render fresh: the security policy differs per request
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
