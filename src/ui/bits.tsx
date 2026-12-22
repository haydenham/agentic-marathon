import type { CSSProperties, ReactNode } from "react";
import type { DayType } from "../shared/plan";

export const TYPE_LABEL: Record<DayType, string> = { rest: "Rest", easy: "Easy", workout: "Workout", long: "Long run", race: "Race" };
/** Effort reads by weight: grey is easy, solid is a workout, blue is the long run, checkers are the finish. */
export const typeFill = (t: DayType) => ({ rest: "bg-rule", easy: "bg-(--easy)", workout: "bg-ink", long: "bg-blue", race: "checker" })[t];
export const mi = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5 font-bold tracking-tight">
      <svg width="30" height="18" viewBox="0 0 30 18" aria-hidden><path d="M2 15C10 15 9 3 16 3s5 7 12 7" fill="none" stroke="currentColor" strokeWidth="4" /></svg>
      Blue Line
    </span>
  );
}

export function Slider({ value, min, max, step = 1, label, valueText, onChange }: { value: number; min: number; max: number; step?: number; label: string; valueText?: string; onChange: (n: number) => void }) {
  const fill = `${((value - min) / (max - min)) * 100}%`;
  return <input type="range" className="slider" style={{ "--fill": fill } as CSSProperties} {...{ min, max, step, value }} aria-label={label} aria-valuetext={valueText} onChange={(e) => onChange(+e.target.value)} />;
}

const PATHS = {
  check: "M5 12.5l4.5 4.5L19 7.5", left: "M14.5 5l-7 7 7 7", right: "M9.5 5l7 7-7 7", close: "M6 6l12 12M18 6L6 18",
  minus: "M6 12h12", plus: "M6 12h12M12 6v12", down: "M5 9.5l7 7 7-7",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4", moon: "M20 14.5A8.5 8.5 0 119.5 4a7 7 0 0010.5 10.5z",
};
export function Icon({ name, size = 20 }: { name: keyof typeof PATHS; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>;
}

export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-sm font-medium text-muted">{label}</span>{children}</label>;
}
