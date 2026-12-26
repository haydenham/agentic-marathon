import { z } from "zod";
import { addDays, daysBetween, mondayOf, weekday } from "./dates";
import type { PaceKey } from "./paces";

export const SurveySchema = z.object({
  race: z.object({
    name: z.string().trim().min(2).max(60),
    short: z.string().trim().min(1).max(20),
    city: z.string().max(60),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  goalSec: z.number().int().min(2 * 3600).max(8 * 3600),
  weeklyMiles: z.number().min(0).max(90),
  longestRun: z.number().min(0).max(26),
  /** Current speed over a known distance: a real result, or what they think they could run all out today. */
  fitness: z.object({ miles: z.number().positive().max(27), sec: z.number().positive().max(30000), raced: z.boolean() }).nullable(),
  runDays: z.array(z.number().int().min(0).max(6)).min(3).max(6),
  longDay: z.number().int().min(0).max(6),
  lifts: z.boolean(),
  injuries: z.array(z.string().max(24)).max(6),
  note: z.string().max(300),
});
export type Survey = z.infer<typeof SurveySchema>;

// What Claude fills in: one compact record per week. Code turns it into days, titles
// and paces, so the model never writes dates, paces or markup.
export const WeekSpecSchema = z.object({
  phase: z.enum(["Base", "Build", "Peak", "Taper", "Race"]),
  /** Days to run this week, 0 = Monday. A subset of the runner's days, so trips and setbacks can thin a week out. */
  runDays: z.array(z.number()),
  longDay: z.number(),
  totalMiles: z.number(),
  longMiles: z.number(),
  longMarathonPaceMiles: z.number(),
  workout: z.object({
    kind: z.enum(["none", "strides", "fartlek", "tempo", "cruise", "intervals", "marathon"]),
    miles: z.number(),
    reps: z.number(),
    amount: z.number(), // minutes (fartlek), miles (tempo, cruise, marathon) or metres (intervals)
  }),
  note: z.string(),
});
export type WeekSpec = z.infer<typeof WeekSpecSchema>;
export type Phase = WeekSpec["phase"];

/** Claude's read on the runner, shown with the plan. */
export const CoachSchema = z.object({
  verdict: z.enum(["comfortable", "realistic", "ambitious", "out of reach"]),
  suggestedGoalMinutes: z.number().nullable(),
  summary: z.string(),
});
export type Coach = z.infer<typeof CoachSchema>;
export const DraftSchema = z.object({ coach: CoachSchema, weeks: z.array(WeekSpecSchema) });

export type DayType = "rest" | "easy" | "workout" | "long" | "race";
export interface Day { date: string; type: DayType; miles: number; title: string; detail: string; pace: PaceKey | null }
export interface Week { index: number; start: string; phase: Phase; note: string; days: Day[]; miles: number }
export interface Plan { start: string; weeks: Week[] }

const half = (n: number) => Math.round(n * 2) / 2;
const round1 = (n: number) => Math.round(n * 10) / 10;

function describeWorkout(w: WeekSpec["workout"]): Pick<Day, "title" | "detail" | "pace"> {
  const { kind, reps, amount } = w;
  switch (kind) {
    case "strides": return { title: `Easy + ${reps} strides`, detail: "Finish with 20-second strides: fast, relaxed, full recovery.", pace: "easy" };
    case "fartlek": return { title: `${reps} × ${amount} min fartlek`, detail: `Warm up 1 mi. ${amount} min hard, ${amount} min easy, at about 10K effort. Cool down 1 mi.`, pace: "interval" };
    case "tempo": return { title: `${amount} mi tempo`, detail: "Warm up 1.5 mi, hold one steady effort, cool down. Comfortably hard.", pace: "threshold" };
    case "cruise": return { title: `${reps} × ${amount} mi threshold`, detail: "Warm up 1.5 mi. Jog 2 min between reps. Even and controlled.", pace: "threshold" };
    case "intervals": return { title: `${reps} × ${amount} m`, detail: "Warm up 1.5 mi. Jog 400 m between reps. Don't race them.", pace: "interval" };
    case "marathon": return { title: `${amount} mi at marathon pace`, detail: "Warm up 1.5 mi, settle into goal pace, cool down.", pace: "marathon" };
    case "none": return { title: "Easy", detail: "Conversational the whole way.", pace: "easy" };
  }
}

/** The hard session goes on the run day furthest from the long run. */
export function qualityDay(runDays: number[], longDay: number) {
  const gap = (d: number) => Math.min((d - longDay + 7) % 7, (longDay - d + 7) % 7);
  return runDays.filter((d) => d !== longDay).sort((a, b) => gap(b) - gap(a) || a - b)[0];
}

function expandWeek(spec: WeekSpec, index: number, start: string, survey: Survey): Week {
  const days: Day[] = Array.from({ length: 7 }, (_, i) => ({
    date: addDays(start, i), type: "rest", miles: 0, title: "Rest", detail: "Nothing today. This is where the work sinks in.", pace: null,
  }));
  const raceIdx = daysBetween(start, survey.race.date);
  const isRaceWeek = raceIdx >= 0 && raceIdx < 7;
  const set = (i: number, d: Omit<Day, "date">) => { days[i] = { date: days[i].date, ...d }; };

  if (isRaceWeek) {
    set(raceIdx, { type: "race", miles: 26.2, title: survey.race.name, detail: "First 10K at goal pace or a few seconds slower. Then go to work.", pace: "marathon" });
    const before = survey.runDays.filter((d) => d < raceIdx - 1);
    before.forEach((d, i) => set(d, i === 0 && before.length > 1
      ? { type: "workout", miles: 5, title: "2 × 1 mi at marathon pace", detail: "Warm up, two relaxed miles at goal pace, cool down.", pace: "marathon" }
      : { type: "easy", miles: 3, title: "Easy + 4 strides", detail: "Keep the legs awake.", pace: "easy" }));
    if (raceIdx > 0) set(raceIdx - 1, { type: "easy", miles: 2, title: "Shakeout", detail: "Very easy. Lay your kit out tonight.", pace: "easy" });
  } else {
    const { longDay, runDays } = spec;
    const hard = spec.workout.kind !== "none";
    const q = hard ? qualityDay(runDays, longDay) : -1;
    const mp = spec.longMarathonPaceMiles;
    if (runDays.length) set(longDay, {
      type: "long", miles: spec.longMiles, pace: "long",
      title: mp > 0 ? `Long run, last ${mp} at marathon pace` : "Long run",
      detail: spec.longMiles >= 13 ? "Practice race fueling: a gel every 35 to 45 minutes." : "Slow and steady. Time on feet is the point.",
    });
    if (hard) set(q, { type: spec.workout.kind === "strides" ? "easy" : "workout", miles: spec.workout.miles, ...describeWorkout(spec.workout) });

    const rest = runDays.filter((d) => d !== longDay && d !== q);
    const easyTotal = spec.totalMiles - spec.longMiles - (hard ? spec.workout.miles : 0);
    // The day after the long run gets the shortest easy run.
    const weights = rest.map((d) => (d === (longDay + 1) % 7 ? 0.7 : 1));
    const sum = weights.reduce((a, b) => a + b, 0);
    let left = half(easyTotal);
    rest.forEach((d, i) => {
      const miles = i === rest.length - 1 ? left : half((easyTotal * weights[i]) / sum);
      left = half(left - miles);
      const recovery = d === (longDay + 1) % 7;
      if (miles > 0) set(d, { type: "easy", miles, title: recovery ? "Recovery run" : "Easy", detail: recovery ? "Slower than you think. Shake out yesterday." : "Conversational the whole way.", pace: "easy" });
    });
  }
  if (survey.lifts && !isRaceWeek) {
    const q = days.findIndex((d) => d.type === "workout");
    if (q >= 0) days[q].detail += " Lift after, so easy days stay easy.";
  }
  return { index, start, phase: spec.phase, note: spec.note, days, miles: round1(days.reduce((a, d) => a + d.miles, 0)) };
}

export const MAX_WEEKS = 30;
export const MIN_WEEKS = 8;

/** Plans start next Monday (or today, if it is Monday). A distant race waits rather than stretching the plan. */
export function planWindow(today: string, raceDate: string) {
  const next = weekday(today) === 0 ? today : addDays(mondayOf(today), 7);
  const raceWeek = mondayOf(raceDate);
  const available = Math.floor(daysBetween(next, raceWeek) / 7) + 1;
  const count = Math.min(available, MAX_WEEKS);
  return { start: addDays(raceWeek, -(count - 1) * 7), count };
}

export function buildPlan(specs: WeekSpec[], start: string, survey: Survey): Plan {
  return { start, weeks: specs.map((s, i) => expandWeek(s, i, addDays(start, i * 7), survey)) };
}

/** Training-safety rules every generated plan must pass. Returns plain-English problems. */
export function checkPlan(specs: WeekSpec[], start: string, survey: Survey): string[] {
  const out: string[] = [];
  const expected = daysBetween(start, mondayOf(survey.race.date)) / 7 + 1;
  if (specs.length !== expected) return [`Expected ${expected} weeks, got ${specs.length}.`];

  const training = specs.slice(0, -1);
  const peak = Math.max(...training.map((w) => w.totalMiles));
  training.forEach((w, i) => {
    const n = `Week ${i + 1}`;
    const hard = w.workout.kind !== "none";
    if ([w.totalMiles, w.longMiles, w.longMarathonPaceMiles, w.workout.miles, w.workout.reps, w.workout.amount].some((v) => !Number.isFinite(v) || v < 0)) { out.push(`${n}: every number must be zero or more.`); return; }
    if (new Set(w.runDays).size !== w.runDays.length || !w.runDays.every((d) => survey.runDays.includes(d))) { out.push(`${n}: runDays must be distinct days from [${survey.runDays}].`); return; }
    if (w.runDays.length === 0) { if (w.totalMiles || w.longMiles || hard) out.push(`${n}: a week with no runDays must have zero miles and no workout.`); return; }
    if (!w.runDays.includes(w.longDay)) { out.push(`${n}: longDay must be one of that week's runDays.`); return; }

    // Compare with the last few weeks, so a cutback or a trip doesn't make the return look like a spike.
    const prev = specs.slice(Math.max(0, i - 3), i);
    const base = i === 0 ? survey.weeklyMiles : Math.max(...prev.map((p) => p.totalMiles));
    // Low-mileage runners need an absolute allowance; percentages alone are too tight.
    const cap = Math.max(base * 1.15, base + 3);
    if (w.totalMiles > cap + 0.01 && !(i === 0 && w.totalMiles <= 12)) out.push(`${n}: ${w.totalMiles} mi is too big a jump from ${base} (limit ${half(cap)}).`);
    const prevLong = i === 0 ? survey.longestRun : Math.max(...prev.map((p) => p.longMiles));
    if (w.longMiles > prevLong + 2.5 && !(i === 0 && w.longMiles <= 6)) out.push(`${n}: long run jumps from ${prevLong} to ${w.longMiles} mi (limit +2.5).`);
    if (w.longMiles > 22) out.push(`${n}: long run is over 22 mi.`);
    if (w.longMarathonPaceMiles > w.longMiles * 0.65) out.push(`${n}: too much marathon pace in the long run.`);

    const easyDays = w.runDays.length - 1 - (hard ? 1 : 0);
    if (easyDays < 0) { out.push(`${n}: a workout needs a second run day.`); return; }
    const easy = w.totalMiles - w.longMiles - (hard ? w.workout.miles : 0);
    if (easyDays === 0 && Math.abs(easy) > 0.5) out.push(`${n}: with no easy days, totalMiles must equal longMiles + workout.miles.`);
    if (easyDays > 0 && easy < easyDays) out.push(`${n}: only ${half(easy)} mi left for ${easyDays} easy day(s).`);
    if (easyDays > 0 && easy / easyDays > Math.max(w.longMiles, 1)) out.push(`${n}: easy runs are longer than the long run.`);
    const { kind, reps, amount, miles } = w.workout;
    const core = { none: 0, strides: 0, fartlek: (reps * amount * 2) / 10, tempo: amount, cruise: reps * amount, intervals: (reps * amount) / 1609, marathon: amount }[kind];
    if (hard && core > miles) out.push(`${n}: the workout's hard part doesn't fit in ${miles} mi.`);
  });
  const last = training.at(-1), second = training.at(-2);
  if (last && last.totalMiles > peak * 0.75) out.push("The week before race week should be at most 75% of peak.");
  if (second && second.totalMiles > peak * 0.9) out.push("The taper should start two weeks before race week.");
  return out;
}
