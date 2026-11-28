import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "./globals.css";

// The link preview image is `opengraph-image.jpg` beside this file: the README's header,
// padded to 1200×630.
export const metadata = {
  metadataBase: new URL("https://synq.cc"),
  title: { default: "SYNQ", template: "%s · SYNQ" },
  icons: { icon: "/icon.png", apple: "/icon.png" },
  openGraph: { siteName: "SYNQ", type: "website" },
  twitter: { card: "summary_large_image" },
} satisfies Metadata;

export const viewport = {
  themeColor: "#141414",
  viewportFit: "cover",
} satisfies Viewport;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {/* The layout stays mounted between pages, so the page rises in once
            on load and later navigations swap instantly. */}
        <div className="enter">{children}</div>
      </body>
    </html>
  );
}
