import type { Survey, WeekSpec } from "./plan";

const half = (n: number) => Math.round(n * 2) / 2;

/** Rule-based plan for the sample dashboard and tests. Real plans come from Claude. */
export function sampleSpecs(survey: Survey, count: number): WeekSpec[] {
  const days = survey.runDays.length;
  const ceiling = Math.max({ 3: 32, 4: 40, 5: 48, 6: 56 }[days] ?? 40, survey.weeklyMiles);
  const training = count - 1;
  const taper = Math.min(2, training - 1);
  const buildLen = training - taper;
  const out: WeekSpec[] = [];
  let level = Math.max(survey.weeklyMiles, days * 3 + 1);
  let long = Math.max(5, Math.min(survey.longestRun, level * 0.42));
  let peak = level, peakLong = long;

  for (let i = 0; i < buildLen; i++) {
    const cutback = i % 4 === 3 && i < buildLen - 1;
    if (i > 0 && !cutback) {
      level = Math.min(ceiling, Math.max(level * 1.07, level + 1.5));
      long = Math.min(20, long + 1.5);
    }
    const total = half(cutback ? level * 0.8 : level);
    const frac = i / buildLen;
    const phase = frac < 0.3 ? "Base" : frac < 0.75 ? "Build" : "Peak";
    const longMiles = half(Math.min(cutback ? long * 0.75 : long, total * (days >= 5 ? 0.46 : 0.52)));
    const workMiles = half(Math.min(8, Math.max(3, total * 0.2)));
    if (!cutback) { peak = Math.max(peak, total); peakLong = Math.max(peakLong, longMiles); }
    out.push({
      phase, runDays: survey.runDays, longDay: survey.longDay, totalMiles: total, longMiles,
      longMarathonPaceMiles: phase === "Peak" && i % 2 === 0 && longMiles >= 12 ? Math.floor(longMiles * 0.4) : 0,
      workout: pickWorkout(phase, i, workMiles, cutback),
      note: cutback ? "Cutback week. The volume drops on purpose: this is where fitness sticks."
        : i === 0 ? "Ease in. Every easy run should feel almost too slow."
        : phase === "Peak" ? "Big week. Sleep and eat like it's your job."
        : phase === "Build" ? "The workout is the only hard day. Protect the rest." : "Building the engine. Consistency beats any single run.",
    });
  }
  for (let t = 0; t < taper; t++) {
    const k = t === taper - 1 ? 0.6 : 0.8;
    const total = half(peak * k);
    out.push({
      phase: "Taper", runDays: survey.runDays, longDay: survey.longDay, totalMiles: total, longMiles: half(Math.min(peakLong * (k - 0.1), total * 0.5)), longMarathonPaceMiles: 0,
      workout: { kind: "marathon", miles: half(Math.min(6, Math.max(3, total * 0.2))), reps: 1, amount: total * 0.2 >= 5 ? 3 : 1 },
      note: "Less volume, same rhythm. Feeling flat is normal.",
    });
  }
  out.push({ phase: "Race", runDays: survey.runDays, longDay: survey.longDay, totalMiles: 26.2, longMiles: 26.2, longMarathonPaceMiles: 0, workout: { kind: "none", miles: 0, reps: 0, amount: 0 }, note: "The work is done. Eat, sleep, lay out your kit." });
  return out;
}

function pickWorkout(phase: string, i: number, miles: number, cutback: boolean): WeekSpec["workout"] {
  if (cutback || miles < 4) return { kind: "strides", miles, reps: 6, amount: 20 };
  if (phase === "Base") return i % 2 ? { kind: "fartlek", miles, reps: miles >= 5 ? 8 : 6, amount: 1 } : { kind: "strides", miles, reps: 6, amount: 20 };
  const core = Math.max(1, Math.floor(miles - 3));
  const kind = i % 3;
  if (kind === 0) return { kind: "tempo", miles, reps: 1, amount: core };
  if (kind === 1) return { kind: "intervals", miles, reps: Math.max(3, core * 2 - 2), amount: 800 };
  return core < 2 ? { kind: "tempo", miles, reps: 1, amount: core } : { kind: "cruise", miles, reps: core, amount: 1 };
}
