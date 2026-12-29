import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "next-themes";
import { LanguageProvider } from "@/contexts/LanguageContext";
import ApiStatus from "@/components/ApiStatus";

export const metadata: Metadata = {
  title: "RepoGuide: a transit map of any codebase",
  description:
    "Paste a GitHub link. RepoGuide writes a wiki with architecture diagrams, a first-week reading path, and a chat that cites files. Built on deepwiki-open.",
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Overpass:wght@400;600;700;800;900&family=Overpass+Mono:wght@400;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased">
        <ThemeProvider attribute="data-theme" defaultTheme="system" enableSystem>
          <LanguageProvider>
            {children}
            <ApiStatus />
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
