import { useEffect, useId, useRef, useState } from "react";
import { motion } from "motion/react";
import type { Plan } from "../shared/plan";
import { monthDay } from "../shared/dates";

interface Props {
  plan: Plan;
  height?: number;
  /** How far along the plan we are, in weeks (2.4 = partway through week 3). null = not started. */
  progress: number | null;
  logged?: number[];
  selected?: number;
  onSelect?: (week: number) => void;
  /** While a plan is still being written: how many weeks it will have, and a steady vertical scale. */
  writing?: { weeks: number; max: number };
}

/** Monotone cubic through the points: smooth, and never overshoots the real mileage. */
function curve(p: [number, number][]) {
  const n = p.length, d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  let s = `M${p[0][0]},${p[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (p[i + 1][0] - p[i][0]) / 3;
    s += `C${p[i][0] + h},${p[i][1] + m[i] * h} ${p[i + 1][0] - h},${p[i + 1][1] - m[i + 1] * h} ${p[i + 1][0]},${p[i + 1][1]}`;
  }
  return s;
}

/** The training plan as a course profile: weekly miles are the hills, the blue line is the ground you've covered. */
export function Course({ plan, height = 260, progress, logged, selected, onSelect, writing }: Props) {
  const box = useRef<HTMLDivElement>(null), path = useRef<SVGPathElement>(null);
  const [width, setWidth] = useState(0), [dot, setDot] = useState<{ x: number; y: number } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => {
      // Browsers can report 0 (or a sliver) for a frame mid-relayout. Unmounting then would replay the intro.
      if (e.contentRect.width > 100) setWidth(e.contentRect.width);
    });
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  const n = plan.weeks.length, slots = writing?.weeks ?? n, padX = 14, top = 34, bottom = 30;
  const max = Math.max(...plan.weeks.map((w) => w.miles), ...(logged ?? [0]), writing?.max ?? 0) * 1.04;
  const slot = (width - padX * 2) / slots;
  const x = (i: number) => padX + slot * (i + 0.5);
  const y = (v: number) => top + (height - top - bottom) * (1 - v / max);
  const d = width && n > 1 ? curve(plan.weeks.map((w, i) => [x(i), y(w.miles)])) : "";
  const cut = writing ? x(n - 1) + 3 : progress === null ? 0 : Math.max(x(0), Math.min(x(n - 1), padX + slot * progress));

  useEffect(() => {
    const el = path.current;
    if (!el || !d || progress === null) return setDot(null);
    let lo = 0, hi = el.getTotalLength();
    for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; if (el.getPointAtLength(mid).x < cut) lo = mid; else hi = mid; }
    const p = el.getPointAtLength(lo);
    setDot({ x: p.x, y: p.y });
  }, [d, cut, progress]);

  const phases = plan.weeks.reduce<{ name: string; from: number; to: number }[]>((a, w, i) => {
    const last = a.at(-1);
    if (last?.name === w.phase) last.to = i; else a.push({ name: w.phase, from: i, to: i });
    return a;
  }, []);
  const focus = hover ?? selected ?? null;
  const f = focus !== null ? plan.weeks[focus] : null;
  const marker = f && progress !== null && f.index === Math.floor(progress) ? null : f; // today's dot already marks this week
  const labelX = focus === null ? 0 : Math.max(82, Math.min(width - 82, x(focus)));

  return (
    <div ref={box} className="relative w-full" style={{ height }} onMouseLeave={() => setHover(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`Weekly mileage from ${plan.weeks[0].miles} miles in week 1 to race week ${n}. The schedule below lists every week.`}>
          <defs>
            <linearGradient id={id + "g"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--blue)" stopOpacity=".45" /><stop offset="1" stopColor="var(--blue)" stopOpacity="0" /></linearGradient>
            <clipPath id={id + "c"}><motion.rect x="0" y="0" height={height} initial={{ width: 0 }} animate={{ width: cut }} transition={{ duration: 1.1, ease: writing ? "linear" : [0.2, 0.8, 0.2, 1] }} /></clipPath>
          </defs>
          {phases.map((p, i) => (
            <g key={p.name + i}>
              {i > 0 && <line x1={x(p.from) - slot / 2} x2={x(p.from) - slot / 2} y1={top} y2={height - 6} stroke="var(--rule)" strokeDasharray="2 5" />}
              {(p.to - p.from + 1) * slot > 44 && <text x={x(p.from) - slot / 2 + (i ? 8 : 0)} y={height - 9} fontSize="13" fontWeight="600" fill="var(--muted)">{p.name}</text>}
            </g>
          ))}
          {logged?.map((v, i) => v > 0 && <rect key={i} x={x(i) - Math.min(5, slot * 0.22)} width={Math.min(10, slot * 0.44)} y={y(v)} height={height - bottom - y(v)} fill="var(--ink)" opacity=".2" />)}
          <path ref={path} d={d} fill="none" stroke={writing ? "none" : "color-mix(in srgb, var(--ink) 32%, var(--bg))"} strokeWidth="6" />
          <g clipPath={`url(#${id}c)`}>
            {!logged && d && <path d={`${d}L${x(n - 1)},${height - bottom}L${x(0)},${height - bottom}Z`} fill={`url(#${id}g)`} />}
            <path d={d} fill="none" stroke="var(--blue)" strokeWidth="7" />
          </g>
          {marker && focus !== null && <line x1={x(focus)} x2={x(focus)} y1={y(marker.miles) + 9} y2={height - bottom} stroke="var(--ink)" strokeWidth="1.5" opacity=".5" />}
          {marker && focus !== null && <circle cx={x(focus)} cy={y(marker.miles)} r="5" fill="var(--bg)" stroke="var(--ink)" strokeWidth="2.5" />}
          {n === slots && <Finish x={x(n - 1)} y={y(plan.weeks[n - 1].miles)} />}
          {dot && <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }}><circle cx={dot.x} cy={dot.y} r="9" fill="#fff" stroke="var(--blue)" strokeWidth="6" /></motion.g>}
        </svg>
      )}
      {f && (
        <div className="pointer-events-none absolute top-0 -translate-x-1/2 text-sm whitespace-nowrap" style={{ left: labelX }}>
          <b>Week {f.index + 1}</b> <span className="text-muted">{monthDay(f.start)} · {f.miles} mi</span>
        </div>
      )}
      {onSelect && width > 0 && (
        <div className="absolute inset-0 flex" style={{ paddingInline: padX }}>
          {plan.weeks.map((w) => <button key={w.index} tabIndex={-1} aria-hidden className="h-full flex-1" onMouseEnter={() => setHover(w.index)} onClick={() => onSelect(w.index)} />)}
        </div>
      )}
    </div>
  );
}

function Finish({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x},${y})`} aria-hidden>
      <line x1="0" x2="0" y1="0" y2="-26" stroke="var(--ink)" strokeWidth="2" />
      {[0, 1, 2].flatMap((c) => [0, 1].map((r) => <rect key={`${c}${r}`} x={-15 + c * 5} y={-26 + r * 5} width="5" height="5" fill={(c + r) % 2 ? "var(--bg)" : "var(--ink)"} stroke="var(--ink)" strokeWidth=".6" />))}
      <circle r="5" fill="var(--ink)" />
    </g>
  );
}
