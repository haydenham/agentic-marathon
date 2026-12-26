/** One run from Strava, trimmed to what the page shows. */
export interface StravaRun { id: string; date: string; name: string; miles: number; sec: number; hr: number | null; climbFt: number | null }

/** What a person typed. For a day synced from Strava, only effort and note are kept, never Strava's numbers. */
export interface RunLog { done: boolean; miles: number | null; sec: number | null; effort: number | null; note: string; source: "manual" | "strava" }
export interface DayLog extends RunLog { runs: StravaRun[] }

/** Typed entries win over Strava. Several Strava runs in a day add up. */
export function mergeLogs(typed: Record<string, RunLog>, runs: StravaRun[]): Record<string, DayLog> {
  const out: Record<string, DayLog> = {};
  for (const [date, l] of Object.entries(typed)) if (l.done) out[date] = { ...l, runs: [] };
  const byDay = new Map<string, StravaRun[]>();
  for (const r of runs) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r]);
  for (const [date, list] of byDay) {
    if (out[date]) { out[date].runs = list; continue; }
    const sum = (f: (r: StravaRun) => number) => list.reduce((a, r) => a + f(r), 0);
    out[date] = { done: true, miles: Math.round(sum((r) => r.miles) * 100) / 100, sec: sum((r) => r.sec), effort: typed[date]?.effort ?? null, note: typed[date]?.note ?? "", source: "strava", runs: list };
  }
  return out;
}
