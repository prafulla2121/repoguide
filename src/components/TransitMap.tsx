/**
 * Hero illustration: go-chi/chi drawn the way RepoGuide draws a codebase.
 * Lines are flows through the code, stations are real functions and files,
 * interchanges are where flows meet. Tracks draw on once; reduced motion skips it.
 */

type Station = { x: number; y: number; label: string; dx?: number; dy?: number; anchor?: 'start' | 'middle' | 'end'; hub?: boolean };
type Line = { name: string; color: string; d: string; stations: Station[] };

const LINES: Line[] = [
  {
    name: 'Request',
    color: 'var(--line-1)',
    d: 'M40 96 H240 L320 176 H570',
    stations: [
      { x: 40, y: 96, label: 'Mux.ServeHTTP', dy: -18, anchor: 'start' },
      { x: 150, y: 96, label: 'context pool', dy: -18 },
      { x: 320, y: 176, label: 'routeHTTP', dx: -14, dy: 30, anchor: 'end', hub: true },
      { x: 450, y: 176, label: 'FindRoute', dy: -18, hub: true },
      { x: 570, y: 176, label: 'handler', dy: -18, anchor: 'end' },
    ],
  },
  {
    name: 'Middleware',
    color: 'var(--line-2)',
    d: 'M320 30 V176 L250 246 H40',
    stations: [
      { x: 320, y: 30, label: 'Use()', dx: 16, dy: 5, anchor: 'start' },
      { x: 250, y: 246, label: 'RequestID', dy: 30 },
      { x: 145, y: 246, label: 'Logger', dy: 30 },
      { x: 40, y: 246, label: 'Recoverer', dy: 30, anchor: 'start' },
    ],
  },
  {
    name: 'Routing tree',
    color: 'var(--line-3)',
    d: 'M450 176 V300 L530 380',
    stations: [
      { x: 450, y: 245, label: 'InsertRoute', dx: 16, dy: 5, anchor: 'start' },
      { x: 450, y: 300, label: 'RegisterMethod', dx: -16, dy: 5, anchor: 'end' },
      { x: 530, y: 380, label: 'tree.go', dx: -16, dy: 5, anchor: 'end' },
    ],
  },
  {
    name: 'Sub-routers',
    color: 'var(--line-4)',
    d: 'M40 370 H300 L376 294',
    stations: [
      { x: 40, y: 370, label: 'Mount', dy: 30, anchor: 'start' },
      { x: 170, y: 370, label: 'Route', dy: 30 },
      { x: 300, y: 370, label: 'Group', dy: 30 },
      { x: 376, y: 294, label: 'Chi.Router', dx: 16, dy: 5, anchor: 'start' },
    ],
  },
];

export default function TransitMap() {
  return (
    <figure className="m-0">
      <svg
        viewBox="0 0 610 420"
        className="w-full h-auto"
        role="img"
        aria-label="Example map of the go-chi/chi codebase: a request line from Mux.ServeHTTP to the handler, a middleware line, a routing tree line and a sub-router line, meeting at routeHTTP and FindRoute."
      >
        {LINES.map((l, i) => (
          <path
            key={l.name}
            d={l.d}
            pathLength={1000}
            className="rg-track"
            style={{ ['--len' as string]: 1000, animationDelay: `${i * 0.25}s` }}
            stroke={l.color}
            strokeWidth={11}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        ))}
        {LINES.flatMap((l) =>
          l.stations.map((s) => (
            <g key={`${l.name}-${s.label}`}>
              <circle
                cx={s.x}
                cy={s.y}
                r={s.hub ? 11 : 7.5}
                fill="var(--station-fill)"
                stroke={s.hub ? 'var(--foreground)' : l.color}
                strokeWidth={s.hub ? 5 : 4}
              />
              <text
                x={s.x + (s.dx ?? 0)}
                y={s.y + (s.dy ?? 0)}
                textAnchor={s.anchor ?? 'middle'}
                fill="var(--foreground)"
                fontSize="15"
                fontWeight={s.hub ? 800 : 600}
              >
                {s.label}
              </text>
            </g>
          )),
        )}
      </svg>
      <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm text-[var(--muted)]">
        {LINES.map((l) => (
          <span key={l.name} className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="inline-block w-6 h-[6px] rounded-full" style={{ background: l.color }} />
            {l.name}
          </span>
        ))}
        <span>go-chi/chi, as RepoGuide maps it</span>
      </figcaption>
    </figure>
  );
}
