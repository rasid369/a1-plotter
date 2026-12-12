import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Source_Sans_3 } from "next/font/google";
import { DESCRIPTION, LanguageProvider } from "@/lib/i18n";
import { EN } from "@/lib/i18n/en";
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
