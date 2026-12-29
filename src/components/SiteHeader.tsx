import Link from 'next/link';
import ThemeToggle from '@/components/theme-toggle';

/** Interchange mark: two lines meeting at one station. */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M2 21 H30" stroke="var(--line-1)" strokeWidth="5" strokeLinecap="round" />
      <path d="M8 3 L16 21 L24 29" stroke="var(--line-2)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx="16" cy="21" r="5.5" fill="var(--station-fill)" stroke="var(--on-sign)" strokeWidth="3" />
    </svg>
  );
}

const NAV = [
  { href: '/', label: 'Map a repo' },
  { href: '/pr', label: 'Explain a PR' },
  { href: '/wiki/projects', label: 'Mapped repos' },
];

export default function SiteHeader({ current }: { current?: string }) {
  return (
    <header className="rg-sign rounded-[10px] px-4 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <Link href="/" className="flex items-center gap-2.5 text-[var(--on-sign)] no-underline">
        <Logo />
        <span className="text-xl font-extrabold tracking-[-0.02em]">RepoGuide</span>
      </Link>
      <nav aria-label="Main" className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-semibold">
        {NAV.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            aria-current={current === href ? 'page' : undefined}
            className="py-1 text-[var(--on-sign)]/85 hover:text-[var(--on-sign)] border-b-[3px] border-transparent aria-[current=page]:border-[var(--line-4)] aria-[current=page]:text-[var(--on-sign)]"
          >
            {label}
          </Link>
        ))}
        <ThemeToggle />
      </nav>
    </header>
  );
}
