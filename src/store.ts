import { useEffect, useState } from "react";
import { addDays, daysBetween, mondayOf, toIso } from "./shared/dates";
import { buildPlan, type Coach, type Plan, type Survey, type WeekSpec } from "./shared/plan";
import { RACES } from "./shared/races";
import { sampleSpecs } from "./shared/sample";

export interface RunLog { done: boolean; miles: number | null; sec: number | null; effort: number | null; note: string; source: "manual" | "strava" }
export interface Saved { survey: Survey; start: string; specs: WeekSpec[]; coach: Coach | null; logs: Record<string, RunLog> }

const KEY = "blue-line-v2";
export const todayIso = () => toIso(new Date());
export const planOf = (s: Saved): Plan => buildPlan(s.specs, s.start, s.survey);

/** Local-only for now. The server step swaps this hook's internals for API calls. */
export function useSaved(demo: boolean) {
  const [saved, setSaved] = useState<Saved | null>(() => {
    if (demo) return demoData();
    try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; }
  });
  useEffect(() => {
    if (demo) return;
    if (saved) localStorage.setItem(KEY, JSON.stringify(saved)); else localStorage.removeItem(KEY);
  }, [saved, demo]);
  return [saved, setSaved] as const;
}

interface Handlers { onStart: (start: string, count: number) => void; onWeeks: (w: WeekSpec[]) => void }

/** Asks the server for a plan and reports weeks as they are written. Throws an Error with a message fit to show. */
export async function requestPlan(survey: Survey, h: Handlers, signal: AbortSignal): Promise<Saved> {
  const offline = "Can't reach the server. Check your connection and try again.";
  const res = await fetch("/api/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(survey), signal })
    .catch((e) => { throw signal.aborted ? e : new Error(offline); });
  if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? offline);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read().catch((e) => { throw signal.aborted ? e : new Error("The connection dropped. Your answers are saved, so try again."); });
    if (done) throw new Error("The connection dropped. Your answers are saved, so try again.");
    buffer += value;
    let end;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, end); buffer = buffer.slice(end + 2);
      const event = block.match(/^event: (.*)$/m)?.[1], data = block.match(/^data: (.*)$/m)?.[1];
      if (!event || !data) continue;
      const v = JSON.parse(data);
      if (event === "start") h.onStart(v.start, v.count);
      else if (event === "weeks") h.onWeeks(v);
      else if (event === "failed") throw new Error(v.error);
      else if (event === "done") return { survey, start: v.start, specs: v.specs, coach: v.coach, logs: {} };
    }
  }
}

/** A made-up runner about five weeks in, so every state of the dashboard is visible. */
function demoData(): Saved {
  const today = todayIso();
  const race = RACES.find((r) => daysBetween(today, r.date) > 80) ?? RACES[RACES.length - 1];
  const survey: Survey = {
    race: { name: race.name, short: race.short, city: race.city, date: race.date }, goalSec: 230 * 60, weeklyMiles: 18, longestRun: 7,
    recentRace: null, runDays: [1, 2, 3, 5, 6], longDay: 5, lifts: true, injuries: [], note: "",
  };
  const start = addDays(mondayOf(today), -35);
  const count = daysBetween(start, mondayOf(race.date)) / 7 + 1;
  const saved: Saved = { survey, start, specs: sampleSpecs(survey, count), logs: {},
    coach: { verdict: "realistic", suggestedGoalMinutes: null, summary: "This is a made-up runner. They started at 18 miles a week, so the plan climbs slowly, with an easier week every fourth. The one thing to get right is keeping the easy days easy." } };
  const paceFor = { easy: 618, long: 610, workout: 560, race: 526, rest: 0 };
  planOf(saved).weeks.flatMap((w) => w.days).filter((d) => d.date < today && d.miles > 0).forEach((d, i) => {
    if (i % 9 === 5) return; // a missed run now and then
    const miles = Math.round((d.miles + ((i * 7) % 5) * 0.06) * 100) / 100;
    const note = i % 6 === 2 ? "Legs felt good. Held back on the hills." : "";
    saved.logs[d.date] = { done: true, miles, sec: Math.round(miles * (paceFor[d.type] + ((i * 13) % 17) - 8)), effort: d.type === "workout" ? 4 : d.type === "long" ? 3 : 2, note, source: i % 7 === 3 ? "manual" : "strava" };
  });
  return saved;
}

export function useTheme() {
  const [theme, set] = useState<"dark" | "light">(() => (localStorage.getItem("blue-line-theme") as "dark" | "light") ?? "dark");
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem("blue-line-theme", theme); }, [theme]);
  return [theme, () => set(theme === "dark" ? "light" : "dark")] as const;
}
