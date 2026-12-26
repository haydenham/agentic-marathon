import { serve } from "@hono/node-server";
import Anthropic from "@anthropic-ai/sdk";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import { daysBetween, toIso } from "../shared/dates";
import { MIN_WEEKS, planWindow, SurveySchema } from "../shared/plan";
import { PlanError, writePlan } from "./coach";
import { stravaRoutes } from "./strava";
import { fileVault } from "./vault";

const app = new Hono();

// Until login exists: a hard ceiling for the whole server, and one plan at a time.
const MAX_PER_DAY = 25;
let recent: number[] = [], busy = false;

app.post("/api/plan", bodyLimit({ maxSize: 8 * 1024 }), async (c) => {
  // Requiring JSON makes browsers block other sites from posting here.
  if (!c.req.header("content-type")?.startsWith("application/json")) return c.json({ error: "Send JSON." }, 415);
  const survey = SurveySchema.safeParse(await c.req.json().catch(() => null));
  if (!survey.success) return c.json({ error: "Some answers don't look right. Go back and check them." }, 400);
  const s = survey.data, today = toIso(new Date());
  const { start, count } = planWindow(today, s.race.date);
  if (!(count >= MIN_WEEKS) || daysBetween(today, s.race.date) > 550 || !s.runDays.includes(s.longDay) || new Set(s.runDays).size !== s.runDays.length)
    return c.json({ error: "That race date or those run days won't work. Go back and check them." }, 400);

  recent = recent.filter((t) => Date.now() - t < 864e5);
  if (busy) return c.json({ error: "Another plan is being written. Try again in a minute." }, 429);
  if (recent.length >= MAX_PER_DAY) return c.json({ error: "That's all the plans for today. Try again tomorrow." }, 429);
  busy = true; recent.push(Date.now());

  return streamSSE(c, async (sse) => {
    const stop = new AbortController(), t0 = Date.now();
    sse.onAbort(() => stop.abort());
    const beat = setInterval(() => void sse.writeSSE({ event: "ping", data: "" }), 15_000);
    try {
      await sse.writeSSE({ event: "start", data: JSON.stringify({ start, count }) });
      const r = await writePlan(s, start, count, (weeks) => void sse.writeSSE({ event: "weeks", data: JSON.stringify(weeks) }), stop.signal);
      console.log(`plan ok: ${count} weeks, ${((Date.now() - t0) / 1000).toFixed(0)}s`, r.usage);
      await sse.writeSSE({ event: "done", data: JSON.stringify({ start, specs: r.specs, coach: r.coach }) });
    } catch (e) {
      if (stop.signal.aborted) return;
      console.error("plan failed:", e instanceof Error ? `${e.name}: ${e.message}` : e);
      const error = e instanceof Anthropic.AuthenticationError ? "The server isn't signed in to Claude."
        : e instanceof Anthropic.RateLimitError ? "Claude is busy right now. Try again in a minute."
        : e instanceof PlanError ? "We couldn't write a safe plan from those answers. Try again, or adjust your goal or days."
        : "Something went wrong writing your plan. Your answers are saved, so try again.";
      await sse.writeSSE({ event: "failed", data: JSON.stringify({ error }) });
    } finally { clearInterval(beat); busy = false; }
  });
});

const env = process.env;
if (env.TOKEN_KEY) app.route("/api/strava", stravaRoutes({
  clientId: env.STRAVA_CLIENT_ID ?? "", clientSecret: env.STRAVA_CLIENT_SECRET ?? "",
  appUrl: env.APP_URL ?? "http://localhost:5199", apiBase: env.STRAVA_API_BASE ?? "https://www.strava.com/api/v3",
}, fileVault(".data", env.TOKEN_KEY)));
else console.warn("TOKEN_KEY is not set, so Strava is off. See .env.example.");

// Local only for now. The deploy step makes this configurable, once login is in place.
serve({ fetch: app.fetch, port: 8787, hostname: "127.0.0.1" }, (i) => console.log(`api on http://127.0.0.1:${i.port}`));
