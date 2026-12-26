import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import type { Day } from "../shared/plan";
import type { DayLog, RunLog } from "../shared/runs";
import { clock, parseTime } from "../shared/paces";
import { toDate } from "../shared/dates";
import { Icon, Labelled } from "./bits";

const EFFORT = ["Very easy", "Easy", "Steady", "Hard", "All out"];

export function LogSheet({ day, log, onSave, onClose }: { day: Day; log?: DayLog; onSave: (l: RunLog | null) => void; onClose: () => void }) {
  const [miles, setMiles] = useState(String(log?.miles ?? (day.miles || "")));
  const [time, setTime] = useState(log?.sec ? clock(log.sec) : "");
  const [effort, setEffort] = useState<number | null>(log?.effort ?? null);
  const [note, setNote] = useState(log?.note ?? "");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const el = ref.current!; el.showModal(); return () => el.close(); }, []);

  const m = Number(miles), okMiles = m > 0 && m <= 100;
  const sec = time.trim() ? parseTime(time) : null, okTime = !time.trim() || !!sec;
  const synced = log?.source === "strava" && !!log.runs.length, untouched = synced && m === log.miles && sec === log.sec;
  const submit = () => {
    if (!okMiles || !okTime) return;
    // Strava's numbers are never copied into saved data. Only what the runner adds is kept.
    onSave(untouched ? { done: false, miles: null, sec: null, effort, note: note.trim(), source: "strava" } : { done: true, miles: m, sec, effort, note: note.trim(), source: "manual" });
  };
  return (
    <dialog ref={ref} aria-labelledby="log-title" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-transparent text-ink backdrop:bg-black/60">
      <motion.form initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 320, damping: 34 }}
        onSubmit={(e) => { e.preventDefault(); submit(); }}
        className="absolute inset-x-0 bottom-0 mx-auto max-h-[94dvh] max-w-lg overflow-y-auto rounded-t-xl bg-raised p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div><h2 id="log-title" className="head text-2xl">{log ? "Edit run" : "Log run"}</h2><p className="text-muted">{toDate(day.date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p></div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Labelled label="Miles"><input className="field bib h-20 text-5xl" inputMode="decimal" autoComplete="off" value={miles} onChange={(e) => setMiles(e.target.value)} /></Labelled>
          <Labelled label="Time"><input className="field bib h-20 text-5xl" autoComplete="off" placeholder="48:30" value={time} onChange={(e) => setTime(e.target.value)} /></Labelled>
        </div>
        <p className={`mt-2 min-h-6 text-sm ${okMiles && okTime ? "text-muted" : "text-error"}`} role="status">
          {!okMiles ? "Enter the miles you ran, like 6.2." : !okTime ? "Use mm:ss or h:mm:ss, like 48:30." : sec ? `${clock(sec / m)} per mile` : "Time is optional."}{synced && (untouched ? " · From Strava" : " · Your numbers will replace Strava's")}
        </p>
        <fieldset className="mt-4"><legend className="mb-2 text-sm font-medium text-muted">How hard was it? {effort && <b className="text-ink">{EFFORT[effort - 1]}</b>}</legend>
          <div className="grid grid-cols-5 gap-2">{EFFORT.map((n, i) => <button type="button" key={n} aria-label={n} aria-pressed={effort === i + 1} className="choice px-0 text-center" onClick={() => setEffort(effort === i + 1 ? null : i + 1)}>{i + 1}</button>)}</div>
        </fieldset>
        <div className="mt-5"><Labelled label="Note"><textarea className="field resize-none" rows={2} maxLength={500} placeholder="Legs, weather, fueling" value={note} onChange={(e) => setNote(e.target.value)} /></Labelled></div>
        <div className="mt-6 flex gap-3">
          {log && !(synced && !log.note && !log.effort) && <button type="button" className="btn btn-quiet" onClick={() => onSave(null)}>Clear</button>}
          <button className="btn btn-main flex-1 text-lg" disabled={!okMiles || !okTime}>Save run</button>
        </div>
      </motion.form>
    </dialog>
  );
}
