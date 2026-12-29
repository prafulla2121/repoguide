"use client";

import { useTheme } from "next-themes";

export default function ThemeToggle() {
  // resolvedTheme, not theme: with "system" the button must flip what is actually shown.
  // Icons switch by CSS (dark: variant) so server and client HTML match.
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <button
      type="button"
      className="cursor-pointer rounded-md p-1.5 border border-current/30 hover:border-current"
      aria-label="Toggle dark mode"
      title="Toggle dark mode"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <g className="hidden dark:inline">
          <circle cx="12" cy="12" r="4.5" />
          <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
        </g>
        <path className="dark:hidden" d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
    </button>
  );
}
