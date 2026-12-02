// One day of half-hourly readings as bars, with a curtain that can be drawn across it. The curtain is the product:
// what everyone but the utility sees.
import { useId } from "react";
import { occupiedSlots, type DayReadings } from "../../shared/tirai.js";

const W = 480;
const H = 200;
const PAD = 22;
const PLEATS = 16;

export function DayChart(p: { day: DayReadings; drawn: boolean; label: string; awayLabel?: string; asleepLabel?: string; compact?: boolean }) {
  const id = useId().replace(/:/g, "");
  const max = Math.max(...p.day.wh, 1);
  const bw = (W - PAD * 2) / 48;
  const occ = occupiedSlots(p.day);
  const quiet = runs(occ.map((o) => !o));
  const hours = [0, 6, 12, 18, 24];
  return (
    <figure className={`chart${p.drawn ? " is-drawn" : ""}${p.compact ? " is-compact" : ""}`}>
      <svg viewBox={`0 0 ${W} ${H + 24}`} role="img" aria-label={p.label}>
        <defs>
          <linearGradient id={`pleat-${id}`} x1="0" x2="1">
            <stop offset="0" stopColor="var(--curtain-deep)" />
            <stop offset=".45" stopColor="var(--curtain)" />
            <stop offset=".8" stopColor="var(--curtain-light)" />
            <stop offset="1" stopColor="var(--curtain-deep)" />
          </linearGradient>
          <clipPath id={`clip-${id}`}><rect x="0" y="0" width={W} height={H} /></clipPath>
        </defs>
        {quiet.filter(([a, b]) => b - a >= 6).map(([a, b]) => (
          <g key={a}>
            <rect x={PAD + a * bw} y={8} width={(b - a) * bw} height={H - 16} className="band" />
            {p.awayLabel && (
              <text x={PAD + ((a + b) / 2) * bw} y={24} className="band-label" textAnchor="middle">
                {a < 15 ? p.asleepLabel : p.awayLabel}
              </text>
            )}
          </g>
        ))}
        {p.day.wh.map((v, i) => {
          const h = Math.max(2, ((H - 40) * v) / max);
          return <rect key={i} x={PAD + i * bw + 1} y={H - 8 - h} width={bw - 2} height={h} rx="1.5" className={occ[i] ? "bar on" : "bar"} />;
        })}
        {hours.map((hr) => (
          <text key={hr} x={PAD + hr * 2 * bw} y={H + 16} className="tick" textAnchor="middle">{String(hr).padStart(2, "0")}:00</text>
        ))}
        <g clipPath={`url(#clip-${id})`} aria-hidden="true">
          <g className="curtain curtain-l">
            {Array.from({ length: PLEATS / 2 }, (_, i) => (
              <rect key={i} x={(i * W) / PLEATS} y="0" width={W / PLEATS + 0.5} height={H} fill={`url(#pleat-${id})`} />
            ))}
          </g>
          <g className="curtain curtain-r">
            {Array.from({ length: PLEATS / 2 }, (_, i) => (
              <rect key={i} x={W / 2 + (i * W) / PLEATS} y="0" width={W / PLEATS + 0.5} height={H} fill={`url(#pleat-${id})`} />
            ))}
          </g>
          <rect className="curtain-rod" x="0" y="0" width={W} height="5" />
        </g>
      </svg>
      <figcaption>{p.label}</figcaption>
    </figure>
  );
}

function runs(flags: boolean[]): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  flags.forEach((f, i) => {
    if (f && start < 0) start = i;
    if ((!f || i === flags.length - 1) && start >= 0) {
      out.push([start, f ? i + 1 : i]);
      start = -1;
    }
  });
  return out;
}
