// All plan dates are plain local calendar days, "YYYY-MM-DD". Noon avoids DST edges.
export const toDate = (iso: string) => new Date(iso + "T12:00:00");
export const toIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (iso: string, n: number) => {
  const d = toDate(iso);
  d.setDate(d.getDate() + n);
  return toIso(d);
};
export const daysBetween = (a: string, b: string) => Math.round((+toDate(b) - +toDate(a)) / 864e5);
/** 0 = Monday ... 6 = Sunday */
export const weekday = (iso: string) => (toDate(iso).getDay() + 6) % 7;
export const mondayOf = (iso: string) => addDays(iso, -weekday(iso));
export const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const DOW_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const monthDay = (iso: string) => toDate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
