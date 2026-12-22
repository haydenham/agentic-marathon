export const MARATHON_MI = 26.2188;

/** Seconds per mile, as [fast, slow]. Same formulas as the original plan page. */
export function paces(goalSec: number) {
  const mp = goalSec / MARATHON_MI;
  return {
    easy: [mp * 1.13, mp * 1.22],
    long: [mp * 1.12, mp * 1.18],
    marathon: [mp, mp],
    threshold: [mp * 0.88, mp * 0.92],
    interval: [mp * 0.85, mp * 0.85],
  } satisfies Record<string, [number, number]>;
}
export type PaceKey = keyof ReturnType<typeof paces>;

export const clock = (sec: number) => {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
};
export const goalClock = (sec: number) => {
  const m = Math.round(sec / 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
};
export const paceRange = ([a, b]: [number, number]) => (Math.round(a) === Math.round(b) ? clock(a) : `${clock(a)}–${clock(b)}`);

/** "24:30", "1:49:00" -> seconds. "1:49" is read as minutes unless hoursFirst. */
export function parseTime(text: string, hoursFirst = false): number | null {
  const m = text.trim().match(/^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/);
  if (!m) return null;
  const [a, b, c] = [+m[1], +m[2], m[3] === undefined ? null : +m[3]];
  if (c !== null) return a * 3600 + b * 60 + c;
  return hoursFirst ? a * 3600 + b * 60 : a * 60 + b;
}

/** Riegel's formula. Rough: it flatters runners with low mileage. */
export const predictMarathon = (miles: number, sec: number) => sec * (MARATHON_MI / miles) ** 1.06;
