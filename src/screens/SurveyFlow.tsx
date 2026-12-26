import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Icon, Labelled, Slider } from "../ui/bits";
import { RACES } from "../shared/races";
import { MIN_WEEKS, planWindow, SurveySchema, type Survey } from "../shared/plan";
import { clock, goalClock, paceRange, paces, parseTime, predictMarathon } from "../shared/paces";
import { addDays, daysBetween, DOW, DOW_LONG, toDate } from "../shared/dates";
import { todayIso } from "../store";

const DISTANCES = [["5K", 3.107], ["10K", 6.214], ["Half", 13.109], ["Marathon", 26.219]] as const;
const INJURIES = ["Shin splints", "Knee", "Achilles or calf", "Foot", "Hip", "Back"];
const longDate = (iso: string) => toDate(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });

interface Draft extends Omit<Survey, "race" | "fitness"> { race: Survey["race"] | null; raceId: string; recentMiles: number | null; recentTime: string; raced: boolean }

export function SurveyFlow({ initial, onDone, onExit }: { initial: Survey | null; onDone: (s: Survey) => void; onExit: () => void }) {
  const today = todayIso();
  const [step, setStep] = useState(0), [dir, setDir] = useState(1);
  const [d, setD] = useState<Draft>(() => initial ? {
    ...initial, raceId: RACES.find((r) => r.name === initial.race.name && r.date === initial.race.date)?.id ?? "other",
    recentMiles: initial.fitness?.miles ?? null, raced: initial.fitness?.raced ?? false,
    recentTime: !initial.fitness ? "" : clock(initial.fitness.sec),
  } : {
    race: null, raceId: "", goalSec: 240 * 60, weeklyMiles: 15, longestRun: 6, recentMiles: 3.107, recentTime: "", raced: false,
    runDays: [1, 2, 3, 5], longDay: 5, lifts: false, injuries: [], note: "",
  });
  const set = (p: Partial<Draft>) => setD((o) => ({ ...o, ...p }));
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step]);

  const races = RACES.filter((r) => planWindow(today, r.date).count >= MIN_WEEKS);
  const typedSec = d.recentMiles ? parseTime(d.recentTime, d.recentMiles > 10) : null;
  // Between 3:50 and 25:00 a mile. Anything else is a typo.
  const recentSec = typedSec && typedSec / d.recentMiles! >= 230 && typedSec / d.recentMiles! <= 1500 ? typedSec : null;
  const predicted = d.recentMiles && recentSec ? predictMarathon(d.recentMiles, recentSec) : null;
  const survey = SurveySchema.safeParse({ ...d, fitness: d.recentMiles && recentSec ? { miles: d.recentMiles, sec: recentSec, raced: d.raced } : null });
  const raceOk = !!d.race && d.race.name.trim().length >= 2 && !!d.race.date && planWindow(today, d.race.date).count >= MIN_WEEKS;
  const p = paces(d.goalSec);
  const toggleDay = (i: number) => {
    const runDays = d.runDays.includes(i) ? d.runDays.filter((x) => x !== i) : [...d.runDays, i].sort();
    set({ runDays, longDay: runDays.includes(d.longDay) ? d.longDay : (runDays.at(-1) ?? d.longDay) });
  };

  const steps: { q: string; help: string; ok: boolean; body: ReactNode }[] = [
    { q: "Which marathon?", help: "Pick your race, or add one that isn't here.", ok: raceOk, body: (
      <div className="grid gap-1" role="radiogroup" aria-label="Marathon">
        {races.map((r) => (
          <button key={r.id} role="radio" aria-checked={d.raceId === r.id} className="choice group flex items-center justify-between gap-4 px-5 py-3.5 text-left"
            onClick={() => set({ raceId: r.id, race: { name: r.name, short: r.short, city: r.city, date: r.date } })}>
            <span><span className="head block text-2xl">{r.name}</span><span className="text-sm font-normal opacity-75">{r.city} · {longDate(r.date)}</span></span>
            <span className="text-right"><span className="bib block text-4xl">{Math.floor(daysBetween(today, r.date) / 7)}</span><span className="text-sm font-normal opacity-75">weeks</span></span>
          </button>
        ))}
        <button role="radio" aria-checked={d.raceId === "other"} className="choice px-5 py-3.5 text-left" onClick={() => set({ raceId: "other", race: { name: "", short: "Race", city: "", date: "" } })}>Another race</button>
        {d.raceId === "other" && d.race && (
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            <Labelled label="Race name"><input className="field" maxLength={60} value={d.race.name} onChange={(e) => set({ race: { ...d.race!, name: e.target.value, short: e.target.value.trim().split(/\s+/)[0]?.slice(0, 20) || "Race" } })} /></Labelled>
            <Labelled label="Race date"><input className="field" type="date" min={addDays(today, MIN_WEEKS * 7)} value={d.race.date} onChange={(e) => set({ race: { ...d.race!, date: e.target.value } })} /></Labelled>
            {d.race.date && !raceOk && d.race.name.trim().length >= 2 && <p className="text-error sm:col-span-2">That's under {MIN_WEEKS} weeks away, too soon to build up safely. Pick a later race.</p>}
          </div>
        )}
      </div>) },
    { q: "What's your goal time?", help: "You can change this later and every pace updates.", ok: true, body: (
      <div>
        <div className="flex items-center justify-between gap-3">
          <button className="icon-btn" aria-label="One minute faster" disabled={d.goalSec <= 9000} onClick={() => set({ goalSec: d.goalSec - 60 })}><Icon name="minus" /></button>
          <output className="bib text-[clamp(7rem,32vw,14rem)]">{goalClock(d.goalSec)}</output>
          <button className="icon-btn" aria-label="One minute slower" disabled={d.goalSec >= 23400} onClick={() => set({ goalSec: d.goalSec + 60 })}><Icon name="plus" /></button>
        </div>
        <Slider label="Goal time" min={150} max={390} step={5} value={Math.round(d.goalSec / 60)} valueText={goalClock(d.goalSec)} onChange={(v) => set({ goalSec: v * 60 })} />
        <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-rule pt-5">
          {([["Race pace", p.marathon], ["Easy days", p.easy], ["Tempo", p.threshold]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="text-lg font-semibold sm:text-xl">{paceRange(v as [number, number])}</dd></div>)}
        </dl>
      </div>) },
    { q: "How much are you running now?", help: "Be honest, not hopeful. Average the last four weeks.", ok: true, body: (
      <div className="grid gap-10">
        <Big value={d.weeklyMiles} unit="miles a week"><Slider label="Miles per week" min={0} max={80} value={d.weeklyMiles} onChange={(weeklyMiles) => set({ weeklyMiles })} /></Big>
        <Big value={d.longestRun} unit="miles, longest recent run"><Slider label="Longest recent run in miles" min={0} max={22} value={d.longestRun} onChange={(longestRun) => set({ longestRun })} /></Big>
      </div>) },
    { q: "How fast could you run today?", help: "Pick any distance and give your best all-out time. An honest guess is fine, no race needed.", ok: !d.recentMiles || !!recentSec, body: (
      <div>
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-5" role="radiogroup" aria-label="Distance">
          {DISTANCES.map(([n, m]) => <button key={n} role="radio" aria-checked={d.recentMiles === m} className="choice" onClick={() => set({ recentMiles: m, recentTime: d.recentMiles === m ? d.recentTime : "" })}>{n}</button>)}
          <button role="radio" aria-checked={d.recentMiles === null} className="choice col-span-2 sm:col-span-1" onClick={() => set({ recentMiles: null, recentTime: "" })}>No idea</button>
        </div>
        {d.recentMiles ? (
          <div className="mt-7">
            <label className="block"><span className="mb-1.5 block text-sm font-medium text-muted">All-out time ({d.recentMiles > 10 ? "h:mm" : "mm:ss"})</span>
              <input className="field bib h-24 max-w-72 text-6xl" autoComplete="off" placeholder={d.recentMiles > 10 ? "1:52" : d.recentMiles > 5 ? "48:00" : "24:00"} value={d.recentTime} onChange={(e) => set({ recentTime: e.target.value })} /></label>
            {d.recentTime.length > 3 && !recentSec && <p className="mt-2 text-error">{typedSec ? "That doesn't look right for this distance. Check the time." : `Use ${d.recentMiles > 10 ? "hours and minutes, like 1:52" : "minutes and seconds, like 24:00"}.`}</p>}
            <div className="mt-4 flex gap-1" role="radiogroup" aria-label="Where this time comes from">
              <button role="radio" aria-checked={!d.raced} className="choice" onClick={() => set({ raced: false })}>My best guess</button>
              <button role="radio" aria-checked={d.raced} className="choice" onClick={() => set({ raced: true })}>I raced this recently</button>
            </div>
            {predicted && (
              <div className="mt-7">
                <p className="text-lg">With full marathon training, that speed is worth about <b>{goalClock(predicted)}</b>. {predicted > d.goalSec * 1.05 ? `Your ${goalClock(d.goalSec)} goal is faster than that.` : "Your weekly miles decide how close you get."}</p>
                {predicted > d.goalSec * 1.05 && predicted <= 23400 && <button className="btn btn-quiet mt-4" onClick={() => set({ goalSec: Math.round(predicted / 60) * 60 })}>Use {goalClock(predicted)} as my goal</button>}
              </div>
            )}
          </div>
        ) : <p className="mt-7 text-lg text-muted">No problem. Your plan will start from your weekly miles, and your goal will be more of a guess.</p>}
      </div>) },
    { q: "Which days can you run?", help: "Choose three to six. Then pick the one for long runs.", ok: d.runDays.length >= 3 && d.runDays.length <= 6, body: (
      <div>
        <div className="grid grid-cols-7 gap-1">
          {DOW.map((n, i) => <button key={n} className="choice px-0 py-6 text-center text-sm sm:text-base" aria-pressed={d.runDays.includes(i)} aria-label={DOW_LONG[i]} onClick={() => toggleDay(i)}>{n}</button>)}
        </div>
        <p className="mt-3 min-h-6 text-error" role="status">{d.runDays.length < 3 ? "Pick at least three days." : d.runDays.length > 6 ? "Keep at least one rest day." : ""}</p>
        <p className="mt-5 mb-3 font-semibold">Long run day</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Long run day">
          {d.runDays.map((i) => <button key={i} role="radio" aria-checked={d.longDay === i} className="choice" onClick={() => set({ longDay: i })}>{DOW_LONG[i]}</button>)}
        </div>
      </div>) },
    { q: "Anything to plan around?", help: "All optional.", ok: true, body: (
      <div className="grid gap-7">
        <div>
          <p className="mb-3 font-semibold">Injuries or trouble spots</p>
          <div className="flex flex-wrap gap-2">{INJURIES.map((n) => <button key={n} className="choice" aria-pressed={d.injuries.includes(n)} onClick={() => set({ injuries: d.injuries.includes(n) ? d.injuries.filter((x) => x !== n) : [...d.injuries, n] })}>{n}</button>)}</div>
        </div>
        <button className="choice flex items-center justify-between py-4 text-left" aria-pressed={d.lifts} onClick={() => set({ lifts: !d.lifts })}>I also lift weights <span className={d.lifts ? "" : "invisible"}><Icon name="check" /></span></button>
        <label className="block"><span className="mb-2 flex justify-between font-semibold">Anything else <span className="font-normal text-muted">{d.note.length}/300</span></span>
          <textarea className="field resize-none" rows={3} maxLength={300} placeholder="Away the second week of February. I hate track workouts." value={d.note} onChange={(e) => set({ note: e.target.value })} /></label>
      </div>) },
  ];

  const s = steps[step], last = step === steps.length - 1;
  const move = (n: number) => {
    if (n > 0 && !s.ok) return;
    if (n > 0 && last) { if (survey.success) onDone(survey.data); return; }
    if (n < 0 && step === 0) return onExit();
    setDir(n); setStep(step + n); window.scrollTo(0, 0);
  };

  return (
    <form className="mx-auto flex min-h-dvh max-w-2xl flex-col px-5 pb-28 sm:pb-32" onSubmit={(e) => { e.preventDefault(); move(1); }}
      onKeyDown={(e) => { const t = e.target as HTMLElement; if (e.key === "Enter" && t.tagName !== "BUTTON" && t.tagName !== "TEXTAREA") { e.preventDefault(); move(1); } }}
      onClick={(e) => { const b = (e.target as HTMLElement).closest("button"); if (b && !b.dataset.nav) e.preventDefault(); }}>
      <header className="flex items-center gap-4 py-5">
        <button type="button" data-nav className="icon-btn shrink-0" aria-label={step ? "Previous question" : "Leave survey"} onClick={() => move(-1)}><Icon name={step ? "left" : "close"} /></button>
        <div className="h-1.5 flex-1 overflow-hidden bg-rule" role="progressbar" aria-label="Survey progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}>
          <motion.div className="h-full bg-blue" initial={false} animate={{ width: `${((step + 1) / steps.length) * 100}%` }} transition={{ type: "spring", stiffness: 130, damping: 22 }} />
        </div>
      </header>
      <div className="flex-1 pt-6 sm:pt-12">
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.section key={step} initial={{ opacity: 0, x: dir * 48 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -48 }} transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}>
            <h1 ref={heading} tabIndex={-1} className="head text-5xl outline-none sm:text-6xl">{s.q}</h1>
            <p className="mt-3 mb-8 text-lg text-muted">{s.help}</p>
            {s.body}
          </motion.section>
        </AnimatePresence>
      </div>
      <footer className="fixed inset-x-0 bottom-0 bg-bg/90 backdrop-blur-md">
        <div className="mx-auto max-w-2xl px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]"><button type="submit" data-nav className="btn btn-main w-full text-lg" disabled={!s.ok}>{last ? "Build my plan" : "Continue"}</button></div>
      </footer>
    </form>
  );
}

function Big({ value, unit, children }: { value: number; unit: string; children: ReactNode }) {
  return <div><p className="mb-2 flex items-end gap-3"><output className="bib text-8xl sm:text-9xl">{value}</output><span className="pb-1.5 text-lg text-muted">{unit}</span></p>{children}</div>;
}
