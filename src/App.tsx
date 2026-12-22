import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useSaved, useTheme } from "./store";
import type { Survey } from "./shared/plan";
import { Landing } from "./screens/Landing";
import { SurveyFlow } from "./screens/SurveyFlow";
import { Build } from "./screens/Build";
import { Dashboard } from "./screens/Dashboard";

type Screen = "landing" | "survey" | "build" | "dashboard";

export function App() {
  const demo = new URLSearchParams(location.search).has("demo");
  const [saved, setSaved] = useSaved(demo);
  const [answers, setAnswers] = useState<Survey | null>(saved?.survey ?? null);
  const [theme, toggleTheme] = useTheme();
  const [screen, setScreen] = useState<Screen>(saved ? "dashboard" : "landing");
  const go = (s: Screen) => { setScreen(s); window.scrollTo(0, 0); };

  return (
    <AnimatePresence mode="wait">
      <motion.div key={screen} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
        {screen === "landing" && <Landing onStart={() => go("survey")} />}
        {screen === "survey" && <SurveyFlow initial={answers} onDone={(s) => { setAnswers(s); go("build"); }} onExit={() => go(saved ? "dashboard" : "landing")} />}
        {screen === "build" && answers && <Build survey={answers} onReady={(s) => { setSaved(s); go("dashboard"); }} onEdit={() => go("survey")} />}
        {screen === "dashboard" && saved && (
          <Dashboard saved={saved} onChange={setSaved} demo={demo} theme={theme} onTheme={toggleTheme} onRestart={() => go("survey")} />
        )}
      </motion.div>
    </AnimatePresence>
  );
}
