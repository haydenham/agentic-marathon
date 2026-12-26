import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Course } from "../ui/Course";
import { Icon, mi, TYPE_LABEL, typeFill, Wordmark } from "../ui/bits";
import { LogSheet } from "../ui/LogSheet";
import { clearStravaResult, planOf, takeStravaResult, todayIso, useStrava, type Saved } from "../store";
import { mergeLogs, type RunLog } from "../shared/runs";
import { addDays, daysBetween, DOW, monthDay, toDate, weekday } from "../shared/dates";
import { clock, goalClock, paceRange, paces } from "../shared/paces";
import type { Day, Week } from "../shared/plan";

interface Props { saved: Saved; onChange: (s: Saved) => void; demo: boolean; theme: "dark" | "light"; onTheme: () => void; onRestart: () => void }

export function Dashboard({ saved, onChange, demo, theme, onTheme, onRestart }: Props) {
  const plan = useMemo(() => planOf(saved), [saved.specs, saved.start, saved.survey]);
  const today = todayIso(), { survey } = saved, p = paces(survey.goalSec);
  const strava = useStrava(plan.start, demo);
  const logs = useMemo(() => mergeLogs(saved.logs, strava.runs), [saved.logs, strava.runs]);
  const [notice, setNotice] = useState(takeStravaResult);
  useEffect(clearStravaResult, []);
  const end = addDays(plan.start, plan.weeks.length * 7 - 1);
  const clamp = (d: string) => (d < plan.start ? plan.start : d > end ? end : d);
  const [picked, setPicked] = useState(() => (today < plan.start ? plan.weeks[0].days.find((d) => d.miles > 0)?.date : null) ?? clamp(today));
  const [logging, setLogging] = useState<string | null>(null);

  const weekIdx = Math.floor(daysBetween(plan.start, picked) / 7), week = plan.weeks[weekIdx];
  const day = week.days[weekday(picked)];
  const logged = (d: Day) => { const l = logs[d.date]; return l ? (l.miles ?? (l.done ? d.miles : 0)) : 0; };
  const weekMiles = (w: Week) => w.days.reduce((a, d) => a + logged(d), 0);
  const progress = today < plan.start ? null : Math.min(plan.weeks.length, daysBetween(plan.start, today) / 7 + 0.07);
  const toRace = Math.max(0, daysBetween(today, survey.race.date));
  const all = plan.weeks.flatMap((w) => w.days);
  const due = all.filter((d) => d.miles > 0 && d.date < today), hit = due.filter((d) => logged(d) > 0).length;
  const total = all.reduce((a, d) => a + logged(d), 0);

  const save = (date: string, log: RunLog | null) => {
    const next = { ...saved.logs };
    if (log) next[date] = log; else delete next[date];
    onChange({ ...saved, logs: next });
    setLogging(null);
  };
  const setGoal = (delta: number) => onChange({ ...saved, survey: { ...survey, goalSec: Math.max(7200, Math.min(28800, survey.goalSec + delta)) } });
  const showWeek = (i: number) => setPicked(clamp(i === Math.floor(daysBetween(plan.start, today) / 7) ? today : (plan.weeks[i].days.find((d) => d.miles > 0)?.date ?? plan.weeks[i].start)));

  const log = logs[day.date], coach = saved.coach;
  const better = coach?.suggestedGoalMinutes && Math.abs(coach.suggestedGoalMinutes * 60 - survey.goalSec) >= 60 && coach.verdict !== "comfortable" && coach.verdict !== "realistic" ? coach.suggestedGoalMinutes * 60 : null;
  const when = picked === today ? "Today" : picked === addDays(today, 1) ? "Tomorrow" : picked === addDays(today, -1) ? "Yesterday" : toDate(picked).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="pb-20">
      <div className="slab" data-blue={day.miles > 0}>
      <div className="mx-auto max-w-6xl px-5 pb-9 sm:px-8 sm:pb-12">
      <header className="flex items-center justify-between gap-3 py-5">
        <Wordmark />
        <div className="flex items-center gap-2">
          {demo && <a href="/" className="btn btn-quiet min-h-11 px-4 text-sm">Leave sample</a>}
          <button className="icon-btn" onClick={onTheme} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}><Icon name={theme === "dark" ? "sun" : "moon"} /></button>
        </div>
      </header>

        <section className="grid gap-x-12 gap-y-8 pt-4 lg:grid-cols-[1fr_300px]" aria-label="Selected day">
          <div className="lg:min-h-[21rem]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={picked} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.16 }}>
                <p className="flex flex-wrap items-center gap-x-3 text-lg"><b>{when}</b><span className="text-muted">{TYPE_LABEL[day.type]}</span></p>
                <div className="mt-4 flex flex-wrap items-end gap-x-7 gap-y-4">
                  {day.miles > 0 && <p className="flex items-end gap-2"><span className="bib text-[clamp(11rem,46vw,19rem)]">{mi(day.miles)}</span><span className="pb-2 text-xl text-muted">mi</span></p>}
                  <div className="max-w-md pb-2">
                    <h1 className="head text-4xl sm:text-5xl">{day.miles ? day.title : "Rest day"}</h1>
                    {day.pace && <p className="mt-2 text-xl font-semibold">{paceRange(p[day.pace] as [number, number])} <span className="text-base font-normal text-muted">per mile</span></p>}
                    <p className="mt-2 text-muted">{day.detail}</p>
                  </div>
                </div>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  {log?.done ? (
                    <>
                      <span className="flex items-center gap-2 font-semibold"><span className="grid size-7 place-items-center rounded-full bg-ink text-bg"><Icon name="check" size={17} /></span>{log.miles ?? mi(day.miles)} mi{log.sec ? ` in ${clock(log.sec)} · ${clock(log.sec / (log.miles || day.miles || 1))}/mi` : ""}</span>
                      <button className="btn btn-quiet" onClick={() => setLogging(day.date)}>Edit run</button>
                      {log.source === "strava" && !log.runs.length && <span className="text-sm text-muted">From Strava (sample)</span>}
                      {log.runs.map((r) => <p key={r.id} className="w-full text-muted">{r.name}{r.hr ? ` · ${r.hr} bpm` : ""}{r.climbFt ? ` · ${r.climbFt} ft climb` : ""} · <a className="font-semibold text-ink underline underline-offset-4" href={`https://www.strava.com/activities/${r.id}`} target="_blank" rel="noreferrer">View on Strava</a></p>)}
                      {log.note && <p className="w-full text-ink/85">“{log.note}”</p>}
                    </>
                  ) : day.date > today ? <p className="text-muted">{today < plan.start ? `Your plan starts ${monthDay(plan.start)}. Until then, keep running what you run now.` : "You can log this once the day comes."}</p> : (
                    <>
                      <button className={`btn ${day.miles ? "btn-main" : "btn-quiet"}`} onClick={() => setLogging(day.date)}>{day.miles ? "Log run" : "Log an extra run"}</button>
                      {day.miles > 0 && <button className="btn btn-quiet" onClick={() => save(day.date, { done: true, miles: null, sec: null, effort: null, note: "", source: "manual" })}><Icon name="check" />Done as planned</button>}
                    </>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          <aside className="grid content-start gap-6 border-t border-rule pt-6 sm:grid-cols-2 lg:grid-cols-1 lg:border-t-0 lg:border-l lg:pt-1 lg:pl-8">
            <div>
              <p className="flex items-end gap-2.5"><span className="bib text-7xl">{toRace}</span><span className="pb-0.5 text-muted">days to<br /><b className="text-ink">{survey.race.name}</b></span></p>
              <p className="mt-2 text-sm text-muted">{toDate(survey.race.date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p>
            </div>
            <div>
              <p className="text-sm text-muted">Goal time</p>
              <div className="mt-1 flex items-center gap-3">
                <button className="icon-btn" aria-label="Goal one minute faster" onClick={() => setGoal(-60)}><Icon name="minus" /></button>
                <output className="bib text-5xl">{goalClock(survey.goalSec)}</output>
                <button className="icon-btn" aria-label="Goal one minute slower" onClick={() => setGoal(60)}><Icon name="plus" /></button>
              </div>
              {better && <button className="mt-3 text-left text-sm underline underline-offset-4" onClick={() => setGoal(better - survey.goalSec)}>Your plan suggests {goalClock(better)}. Use it.</button>}
            </div>
          </aside>
        </section>

      </div>
      </div>

      <main className="mx-auto max-w-6xl px-5 sm:px-8">
        <section className="mt-9" aria-label={`Week ${weekIdx + 1}`}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="head text-xl">Week {weekIdx + 1} <span className="font-medium text-muted">of {plan.weeks.length} · {weekMiles(week).toFixed(1)} of {mi(week.miles)} mi</span></h2>
            <div className="flex gap-2">
              <button className="icon-btn" aria-label="Previous week" disabled={weekIdx === 0} onClick={() => showWeek(weekIdx - 1)}><Icon name="left" /></button>
              <button className="icon-btn" aria-label="Next week" disabled={weekIdx === plan.weeks.length - 1} onClick={() => showWeek(weekIdx + 1)}><Icon name="right" /></button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5 sm:gap-3">
            {week.days.map((d) => <DayTile key={d.date} day={d} done={logged(d) > 0} active={d.date === picked} isToday={d.date === today} missed={d.date < today} max={Math.max(...week.days.map((x) => x.miles), 1)} onPick={() => setPicked(d.date)} />)}
          </div>
          {week.note && <p className="mt-4 text-ink/85">{week.note}</p>}
        </section>

        <section className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
            <h2 className="head text-3xl">The course</h2>
            <p className="text-muted"><b className="text-ink">{total.toFixed(0)}</b> miles logged{due.length > 0 && <> · <b className="text-ink">{hit} of {due.length}</b> runs done</>}</p>
          </div>
          <div className="mt-4 -mx-3"><Course plan={plan} progress={progress} logged={plan.weeks.map(weekMiles)} selected={weekIdx} onSelect={showWeek} /></div>
        </section>

        <section className="mt-14 grid gap-12 lg:grid-cols-[1fr_300px]">
          <Schedule weeks={plan.weeks} current={weekIdx} today={today} weekMiles={weekMiles} logged={logged} onPick={(d) => { setPicked(d); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
          <div>
            <h2 className="head mb-3 text-2xl">Your paces</h2>
            <dl>
              {([["Easy", "easy"], ["Long run", "long"], ["Marathon", "marathon"], ["Threshold", "threshold"], ["Intervals", "interval"]] as const).map(([n, k]) => (
                <div key={k} className="flex items-center justify-between border-b border-rule py-3"><dt className="text-muted">{n}</dt><dd className="font-semibold">{paceRange(p[k] as [number, number])}</dd></div>
              ))}
            </dl>
            {coach && <><h2 className="head mt-10 mb-2 text-2xl">Why this plan</h2><p className="text-muted">{coach.summary}</p></>}
            <h2 className="head mt-10 mb-2 text-2xl">Strava</h2>
            {demo ? <p className="text-muted">The Strava runs here are made up, to show how synced runs will look.</p> : (
              <div aria-live="polite">
                {notice && !strava.error && <p className="mb-2 font-semibold">{notice}</p>}
                {strava.error && <p className="mb-2 text-error">{strava.error}</p>}
                {strava.connected ? (
                  <>
                    <p className="text-muted">{strava.name ? `${strava.name}. ` : ""}{strava.busy ? "Syncing your runs." : strava.runs.length ? `${strava.runs.length} run${strava.runs.length > 1 ? "s" : ""} since your plan started.` : today < plan.start ? `Your runs will show up here from ${monthDay(plan.start)}.` : "No runs yet since your plan started."}</p>
                    <div className="mt-4 flex gap-2"><button className="btn btn-quiet" disabled={strava.busy} onClick={() => void strava.sync(true)}>Sync now</button><button className="btn" disabled={strava.busy} onClick={() => { setNotice(""); void strava.disconnect(); }}>Disconnect</button></div>
                  </>
                ) : (
                  <>
                    <p className="text-muted">{strava.ready ? "Connect once and your runs log themselves. Anything you type by hand wins." : "Strava isn't set up on the server yet. Logging by hand works now."}</p>
                    {strava.ready && !strava.busy && <a className="btn mt-4 bg-[#fc5200] text-white" href="/api/strava/connect">Connect with Strava</a>}
                  </>
                )}
              </div>
            )}
            {!demo && <button className="btn btn-quiet mt-10" onClick={onRestart}>Build a different plan</button>}
          </div>
        </section>
      </main>

      <AnimatePresence>
        {logging && <LogSheet key={logging} day={all.find((d) => d.date === logging)!} log={logs[logging]} onSave={(l) => save(logging, l)} onClose={() => setLogging(null)} />}
      </AnimatePresence>
    </div>
  );
}

function DayTile({ day, done, active, isToday, missed, max, onPick }: { day: Day; done: boolean; active: boolean; isToday: boolean; missed: boolean; max: number; onPick: () => void }) {
  return (
    <button onClick={onPick} aria-pressed={active} aria-label={`${toDate(day.date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}: ${day.miles ? `${mi(day.miles)} miles, ${day.title}` : "rest"}${done ? ", done" : ""}`}
      className="group flex h-56 flex-col items-stretch sm:h-72">
      <span className="flex min-h-0 flex-1 flex-col justify-end">
        <span className={`bib mb-2 text-center text-3xl sm:text-5xl ${day.miles ? "" : "text-muted"}`}>{day.miles ? mi(day.miles) : "–"}</span>
        {day.miles > 0 ? (
          <motion.span className={`flex items-end justify-center pb-2 ${done || !missed ? typeFill(day.type) : "border-2 border-rule"}`} initial={{ height: 0 }} animate={{ height: `${Math.max(16, (day.miles / max) * 72)}%` }} transition={{ type: "spring", stiffness: 170, damping: 24 }}>
            {done && <span className={day.type === "workout" ? "text-bg" : "text-white"}><Icon name="check" size={20} /></span>}
          </motion.span>
        ) : <span className="h-0.5 bg-rule" />}
      </span>
      <span className={`mt-2 py-1.5 text-center text-sm font-semibold transition-colors ${active ? "bg-ink text-bg" : isToday ? "text-ink group-hover:bg-surface" : "text-muted group-hover:bg-surface"}`}>{DOW[weekday(day.date)]}</span>
    </button>
  );
}

function Schedule({ weeks, current, today, weekMiles, logged, onPick }: { weeks: Week[]; current: number; today: string; weekMiles: (w: Week) => number; logged: (d: Day) => number; onPick: (d: string) => void }) {
  const [open, setOpen] = useState<number | null>(current);
  return (
    <div>
      <h2 className="head mb-3 text-2xl">Every week</h2>
      <ol className="border-t border-rule">
        {weeks.map((w) => {
          const isOpen = open === w.index, past = addDays(w.start, 7) <= today, long = Math.max(...w.days.map((d) => d.miles));
          return (
            <li key={w.index} className="border-b border-rule">
              <button className="grid w-full grid-cols-[2.2rem_1fr_auto_1.25rem] items-center gap-3 py-3 text-left" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : w.index)}>
                <span className={`bib text-2xl ${past ? "text-muted" : ""}`}>{w.index + 1}</span>
                <span><b className="font-semibold">{monthDay(w.start)}</b> <span className="text-muted">{w.phase === "Race" ? "Race week" : `${w.phase} · long ${mi(long)}`}</span></span>
                <span className="text-right">{past && <span className="text-muted">{weekMiles(w).toFixed(0)} / </span>}<b className="font-semibold">{mi(w.miles)}</b> mi</span>
                <motion.span animate={{ rotate: isOpen ? 180 : 0 }} className="text-muted"><Icon name="down" size={18} /></motion.span>
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden">
                    <ul className="pb-4 sm:pl-12">
                      {w.days.map((d) => (
                        <li key={d.date}><button onClick={() => onPick(d.date)} className="grid w-full grid-cols-[3rem_1fr_auto] items-center gap-3 rounded px-2 py-2 text-left hover:bg-surface">
                          <span className="text-muted">{DOW[weekday(d.date)]}</span>
                          <span className="flex items-center gap-2.5"><i className={`h-4 w-1.5 shrink-0 ${typeFill(d.type)}`} /><span className={d.miles ? "" : "text-muted"}>{d.title}</span></span>
                          <span className="flex items-center gap-2">{logged(d) > 0 && <span><Icon name="check" size={16} /></span>}{d.miles > 0 && `${mi(d.miles)} mi`}</span>
                        </button></li>
                      ))}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
