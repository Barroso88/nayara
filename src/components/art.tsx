/** Original decorative artwork and small visual pieces from the design reference. */

export function Lotus({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 32" className={className} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden>
      <path d="M24 3c5 5 7 10 7 14s-3 8-7 11c-4-3-7-7-7-11s2-9 7-14Z" />
      <path d="M17 13c-4-2-7-2-10-1 0 8 7 15 17 16M31 13c4-2 7-2 10-1 0 8-7 15-17 16" />
      <path d="M9 20c-3 0-5 1-7 2 4 6 13 8 22 6M39 20c3 0 5 1 7 2-4 6-13 8-22 6" />
    </svg>
  );
}

/** The symbol of male accounts, drawn in the same line style as the lotus. */
export function Mountain({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 32" className={className} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      <path d="M3 27 17 6l14 21M24 17l7-8 14 18M2 27h44" />
      <path d="m12.5 13 2.5 3 2-2.5 2 2.500 2.500-3" />
    </svg>
  );
}

/** Layered peaks, the male counterpart of the blossom and the leaves. */
export function Range({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMaxYMax slice" className={className} fill="var(--sage-deep)" aria-hidden>
      <circle cx="262" cy="46" r="17" opacity="0.22" />
      <path d="M40 180 132 82l34 34 52-68 102 112v20Z" opacity="0.16" />
      <path d="M0 180 96 122l40 26 66-60 50 46 28-18 40 36v28Z" opacity="0.3" />
      <path d="M90 180l96-44 38 20 46-30 50 28v26Z" opacity="0.55" />
    </svg>
  );
}

function Flower({ x, y, r, turn = 0 }: { x: number; y: number; r: number; turn?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${r / 40})`}>
      {[0, 72, 144, 216, 288].map((a) => (
        <path key={a} transform={`rotate(${a})`} fill="url(#petal)" d="M0 0C-24-10-30-34-14-40c6-2 11 2 14 7 3-5 8-9 14-7 16 6 10 30-14 40Z" />
      ))}
      {[10, 80, 150, 220, 290].map((a) => (
        <g key={a} transform={`rotate(${a})`} stroke="#c9818a" strokeWidth="1.2">
          <path d="M0 0v-15" /><circle cy="-16" r="2" fill="#d9a25c" stroke="none" />
        </g>
      ))}
      <circle r="5" fill="#d98f8f" />
    </g>
  );
}

export function Blossom({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMaxYMid slice" className={className} aria-hidden>
      <defs>
        <radialGradient id="petal" cx="50%" cy="100%" r="100%">
          <stop offset="0" stopColor="#eaa9ae" /><stop offset="0.55" stopColor="#f6d3d1" /><stop offset="1" stopColor="#fdf0ea" />
        </radialGradient>
      </defs>
      <g fill="none" stroke="#8a6a55" strokeLinecap="round">
        <path d="M322 160C260 138 232 112 188 102S110 92 72 66" strokeWidth="5" />
        <path d="M230 118c4-30 24-58 60-78M160 98c-6-22-2-42 14-58" strokeWidth="2" />
      </g>
      <g fill="#9bab85">
        <path d="M205 108c10 24 34 30 52 26-10-22-30-30-52-26ZM120 87c-6 20-24 28-40 27 6-19 22-28 40-27ZM272 58c22-6 36 4 44 16-18 8-36 2-44-16Z" />
      </g>
      <Flower x={232} y={74} r={44} turn={12} />
      <Flower x={164} y={104} r={34} turn={-20} />
      <Flower x={292} y={122} r={30} turn={30} />
      <Flower x={176} y={36} r={22} turn={8} />
      <Flower x={88} y={66} r={16} turn={-10} />
      {[[292, 34, 9], [112, 76, 6], [262, 152, 7], [198, 140, 5]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#efbcbc" />)}
    </svg>
  );
}

export function Leaves({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 70" className={className} fill="currentColor" aria-hidden>
      <path d="M62 70C50 48 52 22 72 4c10 20 8 44-10 66ZM60 70C40 66 26 52 24 34c22 4 36 18 36 36ZM66 70c4-18 16-28 34-28-2 18-16 30-34 28Z" />
    </svg>
  );
}

const TINTS = {
  sage: "bg-sage-soft text-sage-deep", rose: "bg-rose-soft text-rose-deep", blue: "bg-blue-soft text-blue-deep",
  gold: "bg-gold-soft text-gold-deep", lilac: "bg-lilac-soft text-lilac-deep",
};
export type Tint = keyof typeof TINTS;

export function Bubble({ tint = "sage", children, className = "size-10" }: { tint?: Tint; children: React.ReactNode; className?: string }) {
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bubble ${TINTS[tint]} ${className}`}>{children}</span>;
}

export function Sparkline({ values, color = "var(--sage)", className = "h-9 w-24" }: { values: number[]; color?: string; className?: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values), span = Math.max(...values) - min || 1;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 96 + 2},${33 - ((v - min) / span) * 30}`).join(" ");
  return (
    <svg viewBox="0 0 100 36" preserveAspectRatio="none" className={className} aria-hidden>
      <polygon points={`2,36 ${points} 98,36`} fill={color} opacity="0.1" />
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Ring({ ratio, color, children }: { ratio: number; color: string; children: React.ReactNode }) {
  const c = 2 * Math.PI * 24;
  return (
    <span aria-hidden className="relative grid size-14 place-items-center">
      <svg viewBox="0 0 56 56" className="absolute inset-0 -rotate-90">
        <circle cx="28" cy="28" r="24" fill="none" stroke="var(--line)" className="ring-line" />
        <circle cx="28" cy="28" r="24" fill="none" stroke={color} className="ring-line" strokeLinecap="round" strokeDasharray={`${Math.max(0, Math.min(1, ratio)) * c} ${c}`} />
      </svg>
      <span style={{ color }}>{children}</span>
    </span>
  );
}
