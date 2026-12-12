import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Source_Sans_3 } from "next/font/google";
import { DESCRIPTION, LanguageProvider } from "@/lib/i18n";
import { EN } from "@/lib/i18n/en";
import { BASE_PATH } from "@/lib/app-mode";
import "./globals.css";

const sans = Source_Sans_3({
  variable: "--font-sans",
  subsets: ["latin"],
});

const mono = IBM_Plex_Mono({
  variable: "--font-mono",
  weight: ["400", "500"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "A1 Plotter",
  description:
    EN[DESCRIPTION],
  // Prefixed with BASE_PATH so assets resolve on GitHub Pages sub-path deploys.
  icons: {
    icon: [
      { url: `${BASE_PATH}/favicon-96x96.png`, type: "image/png", sizes: "96x96" },
      { url: `${BASE_PATH}/favicon.svg`, type: "image/svg+xml" },
    ],
    shortcut: `${BASE_PATH}/favicon.ico`,
    apple: [
      { url: `${BASE_PATH}/apple-touch-icon.png`, sizes: "180x180" },
    ],
  },
  manifest: `${BASE_PATH}/site.webmanifest`,
};

export const viewport: Viewport = {
  themeColor: "#07090b",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} h-full antialiased`}>
      <body className="h-dvh overflow-hidden font-[family-name:var(--font-sans)]">
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
