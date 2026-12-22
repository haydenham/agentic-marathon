import { motion } from "motion/react";
import { Wordmark } from "../ui/bits";

export function Landing({ onStart }: { onStart: () => void }) {
  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden px-5 py-5 sm:px-10 sm:py-8">
      <Wordmark />
      <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] w-full" viewBox="0 0 1200 600" preserveAspectRatio="none" aria-hidden>
        <motion.path d="M-20 560C160 560 190 470 320 470s120 60 230 40 130-250 270-250 110 90 210 60S1150 60 1230 40" fill="none" stroke="var(--blue)" strokeWidth="44" vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 2.2, ease: [0.3, 0, 0.1, 1] }} />
      </svg>
      <div className="relative mt-[8vh] max-w-3xl">
        <h1 className="bib text-[clamp(5.6rem,min(19vw,24vh),14rem)]">Follow the<br />blue line.</h1>
        <p className="mt-7 max-w-[34ch] text-lg text-ink/85 sm:text-xl">On race day it marks the measured route. Until then, this is yours: a marathon plan built around your week.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button className="btn btn-main text-lg" onClick={onStart}>Build my plan</button>
          <a className="btn btn-quiet" href="?demo">See a sample</a>
        </div>
      </div>
    </main>
  );
}
