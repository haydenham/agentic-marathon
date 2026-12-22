import { expect, it } from "vitest";
import { finishedWeeks } from "./coach";

const week = { phase: "Base", runDays: [1, 5], longDay: 5, totalMiles: 10, longMiles: 6, longMarathonPaceMiles: 0, workout: { kind: "none", miles: 0, reps: 0, amount: 0 }, note: 'Tricky } ] "note" {' };
it("reads only complete weeks from partial JSON", () => {
  const full = JSON.stringify({ coach: { summary: "[x]" }, weeks: [week, week, week] });
  expect(finishedWeeks(full)).toEqual([week, week, week]);
  const counts = Array.from({ length: full.length }, (_, i) => finishedWeeks(full.slice(0, i)).length);
  expect(counts).toEqual([...counts].sort());
  expect(counts[0]).toBe(0);
  expect(new Set(counts)).toEqual(new Set([0, 1, 2, 3]));
});
