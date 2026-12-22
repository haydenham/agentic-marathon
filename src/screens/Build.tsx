import { useEffect, useMemo, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { Course } from "../ui/Course";
import { mi, Wordmark } from "../ui/bits";
import { requestPlan, type Saved } from "../store";
import { buildPlan, type Survey, type WeekSpec } from "../shared/plan";
import { goalClock } from "../shared/paces";
import { monthDay } from "../shared/dates";

const VERDICT = { comfortable: "is well within reach", realistic: "is a realistic goal", ambitious: "is ambitious", "out of reach": "is out of reach for this race" };

/** The plan draws itself here while Claude writes it, week by week. */
export function Build({ survey, onReady, onEdit }: { survey: Survey; onReady: (s: Saved) => void; onEdit: () => void }) {
  const [run, setRun] = useState(0);
  const [win, setWin] = useState<{ start: string; count: number } | null>(null);
  const [weeks, setWeeks] = useState<WeekSpec[]>([]);
  const [saved, setSaved] = useState<Saved | null>(null), [error, setError] = useState("");

  useEffect(() => {
    const stop = new AbortController();
    setError(""); setWeeks([]); setSaved(null);
    // The timeout keeps React's development double-mount from paying for two plans.
    const t = setTimeout(() => {
      requestPlan(survey, { onStart: (start, count) => setWin({ start, count }), onWeeks: setWeeks }, stop.signal)
        .then((s) => { setWeeks(s.specs); setSaved(s); })
        .catch((e: Error) => { if (!stop.signal.aborted) setError(e.message); });
    });
    return () => { clearTimeout(t); stop.abort(); };
  }, [survey, run]);

  const plan = useMemo(() => (win && weeks.length ? buildPlan(weeks, win.start, survey) : null), [weeks, win, survey]);
  const miles = plan ? plan.weeks.reduce((a, w) => a + w.miles, 0) : 0;
  const count = useMotionValue(0), shown = useTransform(count, (v) => Math.round(v));
  useEffect(() => { const c = animate(count, miles, { duration: 1.1, ease: "linear" }); return () => c.stop(); }, [miles, count]);

  const coach = saved?.coach, suggested = coach?.suggestedGoalMinutes ? coach.suggestedGoalMinutes * 60 : null;
  const training = saved ? plan!.weeks.slice(0, -1) : [];
  const open = (goalSec: number) => saved && onReady({ ...saved, survey: { ...survey, goalSec } });

  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col px-5 py-5 sm:px-8">
      <Wordmark />
      <div className="mt-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
        <h1 className="head text-4xl sm:text-6xl">{survey.race.name}<br /><span className="text-muted">in {goalClock(survey.goalSec)}</span></h1>
        <p className="flex items-end gap-3"><motion.span className="bib text-8xl sm:text-9xl">{shown}</motion.span><span className="pb-1 text-muted">miles from here<br />to the finish</span></p>
      </div>
      <div className="mt-6 h-[250px]">{plan && win && <Course plan={plan} progress={null} height={250} writing={{ weeks: win.count, max: Math.max(38, survey.weeklyMiles * 1.35) }} />}</div>

      <div className="mt-5 min-h-56" aria-live="polite">
        {error ? (
          <div className="max-w-[56ch]">
            <p className="text-lg">{error}</p>
            <div className="mt-6 flex flex-wrap gap-3"><button className="btn btn-main" onClick={() => setRun(run + 1)}>Try again</button><button className="btn btn-quiet" onClick={onEdit}>Change my answers</button></div>
          </div>
        ) : !saved ? (
          <p className="text-lg"><span className="pulse mr-3 inline-block size-2.5 bg-blue" />{weeks.length === 0 ? "Working out your plan. This takes about half a minute." : weeks.length === win?.count ? "Checking it over" : `Writing week ${weeks.length + 1} of ${win?.count}`}</p>
        ) : (
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="grid gap-x-14 gap-y-7 lg:grid-cols-[1fr_auto] lg:items-end">
            <div className="max-w-[62ch]">
              {coach && <h2 className="head text-3xl">{goalClock(survey.goalSec)} {VERDICT[coach.verdict]}.</h2>}
              {coach && <p className="mt-3 text-lg">{coach.summary}</p>}
              <p className="mt-3 text-muted">{plan!.weeks.length} weeks from {monthDay(plan!.start)}. Biggest week {mi(Math.max(...training.map((w) => w.miles)))} miles, longest run {mi(Math.max(...training.flatMap((w) => w.days.map((d) => d.miles))))}.</p>
            </div>
            <div className="flex flex-wrap gap-3 lg:flex-col">
              {suggested && suggested !== survey.goalSec
                ? <><button className="btn btn-main text-lg" onClick={() => open(suggested)}>Train for {goalClock(suggested)}</button><button className="btn btn-quiet" onClick={() => open(survey.goalSec)}>Keep {goalClock(survey.goalSec)}</button></>
                : <button className="btn btn-main text-lg" onClick={() => open(survey.goalSec)}>Open my plan</button>}
            </div>
          </motion.div>
        )}
      </div>
    </main>
  );
}
