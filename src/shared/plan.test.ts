import { describe, expect, it } from "vitest";
import { addDays, weekday } from "./dates";
import { paces, clock, parseTime, predictMarathon } from "./paces";
import { buildPlan, checkPlan, planWindow, qualityDay, type Survey, type WeekSpec } from "./plan";
import { sampleSpecs } from "./sample";

const base: Survey = {
  race: { name: "Milwaukee Marathon", short: "Milwaukee", city: "", date: "2027-04-10" },
  goalSec: 230 * 60, weeklyMiles: 15, longestRun: 6, recentRace: null,
  runDays: [1, 2, 3, 5, 6], longDay: 5, lifts: true, injuries: [], note: "",
};
const today = "2026-12-22";
const runners: Record<string, Survey> = {
  "Saturday race, 15 mpw": base,
  "beginner, 3 days": { ...base, goalSec: 330 * 60, weeklyMiles: 8, longestRun: 3, runDays: [1, 3, 6], longDay: 6, race: { ...base.race, date: "2027-06-19" } },
  "starting from zero": { ...base, weeklyMiles: 0, longestRun: 0, runDays: [0, 2, 5], race: { ...base.race, date: "2027-10-10" } },
  "fast, 6 days, Monday race": { ...base, goalSec: 170 * 60, weeklyMiles: 50, longestRun: 16, runDays: [0, 1, 2, 3, 5, 6], race: { ...base.race, date: "2027-04-19" } },
  "short runway": { ...base, weeklyMiles: 25, longestRun: 12, race: { ...base.race, date: "2027-02-21" } },
};

describe.each(Object.entries(runners))("%s", (_, s) => {
  const w = planWindow(today, s.race.date);
  const specs = sampleSpecs(s, w.count);
  const plan = buildPlan(specs, w.start, s);
  it("passes the safety checks", () => expect(checkPlan(specs, w.start, s)).toEqual([]));
  it("puts one race on race day and nothing after it", () => {
    const days = plan.weeks.flatMap((x) => x.days);
    expect(days.filter((d) => d.type === "race").map((d) => d.date)).toEqual([s.race.date]);
    expect(days.filter((d) => d.date > s.race.date).every((d) => d.type === "rest")).toBe(true);
  });
  it("only schedules chosen days and keeps weekly totals", () => {
    plan.weeks.slice(0, -1).forEach((x, i) => {
      expect(x.days.filter((d) => d.miles > 0).every((d) => s.runDays.includes(weekday(d.date)))).toBe(true);
      expect(Math.abs(x.miles - specs[i].totalMiles)).toBeLessThanOrEqual(0.5);
      expect(x.days.every((d) => d.miles >= 0)).toBe(true);
    });
  });
  it("starts on a Monday in the future", () => { expect(weekday(plan.start)).toBe(0); expect(plan.start >= today).toBe(true); });
});

describe("checkPlan rejects", () => {
  const w = planWindow(today, base.race.date);
  const broken = (f: (s: WeekSpec[]) => void) => { const s = sampleSpecs(base, w.count); f(s); return checkPlan(s, w.start, base).join(" "); };
  it("mileage spikes", () => expect(broken((s) => { s[4].totalMiles = 60; })).toMatch(/too big a jump/));
  it("long-run spikes", () => expect(broken((s) => { s[4].longMiles = 18; })).toMatch(/long run jumps/));
  it("missing weeks", () => expect(broken((s) => { s.pop(); })).toMatch(/Expected/));
  it("days the runner didn't offer", () => expect(broken((s) => { s[2].runDays = [0, 5]; })).toMatch(/runDays must be/));
  it("workouts that don't fit", () => expect(broken((s) => { s[6].workout = { kind: "tempo", miles: 4, reps: 1, amount: 9 }; })).toMatch(/doesn't fit/));
  it("no taper", () => expect(broken((s) => { s[s.length - 2].totalMiles = 40; })).toMatch(/75%/));
});

it("handles a week off for a trip", () => {
  const w = planWindow(today, base.race.date), s = sampleSpecs(base, w.count);
  s[6] = { ...s[6], runDays: [], totalMiles: 0, longMiles: 0, longMarathonPaceMiles: 0, workout: { kind: "none", miles: 0, reps: 0, amount: 0 } };
  expect(checkPlan(s, w.start, base)).toEqual([]);
  expect(buildPlan(s, w.start, base).weeks[6].days.every((d) => d.type === "rest")).toBe(true);
});
it("matches the original page's paces for a 3:50 goal", () => {
  const p = paces(230 * 60);
  expect(clock(p.marathon[0])).toBe("8:46");
  expect(clock(p.easy[0])).toBe("9:55");
});
it("reads times", () => {
  expect(parseTime("24:30")).toBe(1470);
  expect(parseTime("1:49:00")).toBe(6540);
  expect(parseTime("3:50", true)).toBe(13800);
  expect(parseTime("3:75")).toBeNull();
  expect(Math.round(predictMarathon(13.1094, 6540) / 60)).toBe(227);
});
it("keeps the hard day away from the long run", () => expect(qualityDay([1, 2, 3, 5, 6], 5)).toBe(1));
it("handles DST", () => expect(addDays("2027-03-13", 2)).toBe("2027-03-15"));
