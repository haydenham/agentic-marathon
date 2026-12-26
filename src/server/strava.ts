import { randomBytes, timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { addDays, daysBetween, toDate, toIso } from "../shared/dates";
import type { StravaRun } from "../shared/runs";
import type { Connection, Vault } from "./vault";

export interface StravaConfig { clientId: string; clientSecret: string; appUrl: string; apiBase: string }
type Fetch = typeof fetch;
class StravaError extends Error { constructor(message: string, readonly status: 401 | 429 | 502) { super(message); } }

const RUNS = new Set(["Run", "TrailRun", "VirtualRun"]);
const CACHE_MS = 10 * 60_000; // Strava allows up to 7 days
const token = () => randomBytes(32).toString("base64url");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Everything that touches Strava. Its data goes to the runner's own page and nowhere else: never to Claude, never to disk. */
export function stravaRoutes(cfg: StravaConfig, vault: Vault, http: Fetch = fetch) {
  const app = new Hono(), secure = cfg.appUrl.startsWith("https:");
  const ready = !!(cfg.clientId && cfg.clientSecret);
  const cache = new Map<string, { at: number; from: string; runs: StravaRun[] }>();
  const refreshing = new Map<string, Promise<Connection>>();
  const session = (c: Context) => getCookie(c, "sid") ?? "";
  const home = (c: Context, result: string) => c.redirect(`${cfg.appUrl}/?strava=${result}`);

  const tokens = async (params: Record<string, string>) => {
    const r = await http("https://www.strava.com/oauth/token", {
      method: "POST", signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...params }),
    });
    if (!r.ok) throw new StravaError(`token request returned ${r.status}`, r.status === 429 ? 429 : r.status < 500 ? 401 : 502);
    return r.json();
  };

  /** Strava replaces the refresh token on use, so two tabs must never refresh at once. */
  const fresh = (sid: string, conn: Connection) => {
    if (conn.expiresAt * 1000 > Date.now() + 5 * 60_000) return Promise.resolve(conn);
    let p = refreshing.get(sid);
    if (!p) {
      p = tokens({ grant_type: "refresh_token", refresh_token: conn.refresh }).then((t) => {
        const next = { ...conn, access: t.access_token, refresh: t.refresh_token, expiresAt: t.expires_at };
        vault.set(sid, next);
        return next;
      }).finally(() => refreshing.delete(sid));
      refreshing.set(sid, p);
    }
    return p;
  };

  const loadRuns = async (conn: Connection, from: string) => {
    const out: StravaRun[] = [];
    // A day early, because `after` is an instant and the plan uses the runner's local dates.
    const after = Math.floor(+toDate(addDays(from, -1)) / 1000);
    for (let page = 1; page <= 6; page++) {
      const r = await http(`${cfg.apiBase}/athlete/activities?after=${after}&per_page=100&page=${page}`, { headers: { authorization: `Bearer ${conn.access}` }, signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new StravaError(`activities returned ${r.status}`, r.status === 401 ? 401 : r.status === 429 ? 429 : 502);
      const list: any[] = await r.json();
      for (const a of list) {
        const date = String(a.start_date_local ?? "").slice(0, 10);
        if (!RUNS.has(a.sport_type ?? a.type) || date < from || !(a.distance > 0)) continue;
        out.push({
          id: String(a.id_str ?? a.id), date, name: String(a.name ?? "Run").slice(0, 120), miles: Math.round(a.distance / 16.09344) / 100, sec: a.moving_time ?? 0,
          hr: a.average_heartrate ? Math.round(a.average_heartrate) : null, climbFt: a.total_elevation_gain != null ? Math.round(a.total_elevation_gain * 3.28084) : null,
        });
      }
      if (list.length < 100) break;
    }
    return out;
  };

  app.use(async (c, next) => { await next(); c.header("cache-control", "no-store"); });

  app.get("/connect", (c) => {
    if (!ready) return home(c, "setup");
    const state = token();
    setCookie(c, "strava_state", state, { httpOnly: true, secure, sameSite: "Lax", path: "/api/strava", maxAge: 600 });
    return c.redirect("https://www.strava.com/oauth/authorize?" + new URLSearchParams({
      client_id: cfg.clientId, response_type: "code", redirect_uri: `${cfg.appUrl}/api/strava/callback`, approval_prompt: "auto",
      scope: "activity:read,activity:read_all", state, // the second covers "Only You" runs, and can be unticked
    }));
  });

  app.get("/callback", async (c) => {
    const { code, state, error, scope } = c.req.query(), expected = getCookie(c, "strava_state") ?? "";
    deleteCookie(c, "strava_state", { path: "/api/strava" });
    if (!expected || !state || !same(state, expected)) return home(c, "expired");
    if (error || !code) return home(c, "denied");
    if (!/activity:read/.test(scope ?? "")) return home(c, "scope");
    try {
      const t = await tokens({ grant_type: "authorization_code", code });
      const sid = token(); // a new session on every connect
      if (session(c)) { vault.set(session(c), null); cache.delete(session(c)); }
      vault.set(sid, { athleteId: t.athlete?.id, name: [t.athlete?.firstname, t.athlete?.lastname].filter(Boolean).join(" "), access: t.access_token, refresh: t.refresh_token, expiresAt: t.expires_at });
      setCookie(c, "sid", sid, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
      return home(c, "connected");
    } catch (e) {
      console.error("strava connect failed:", (e as Error).message);
      return home(c, "failed");
    }
  });

  app.get("/runs", async (c) => {
    const sid = session(c), conn = sid ? vault.get(sid) : null;
    if (!conn) return c.json({ ready, connected: false });
    const from = c.req.query("from") ?? "", today = toIso(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !(Math.abs(daysBetween(from, today)) < 400)) return c.json({ error: "Bad start date." }, 400);
    const hit = cache.get(sid), age = hit ? Date.now() - hit.at : Infinity;
    const base = { ready, connected: true, name: conn.name };
    if (hit?.from === from && age < (c.req.query("force") ? 20_000 : CACHE_MS)) return c.json({ ...base, runs: hit.runs });
    try {
      const runs = await loadRuns(await fresh(sid, conn), from);
      for (const [k, v] of cache) if (Date.now() - v.at > CACHE_MS) cache.delete(k);
      cache.set(sid, { at: Date.now(), from, runs });
      return c.json({ ...base, runs });
    } catch (e) {
      const status = e instanceof StravaError ? e.status : 502;
      console.error("strava sync failed:", (e as Error).message);
      if (status === 401) { vault.set(sid, null); cache.delete(sid); return c.json({ ready, connected: false, error: "Strava access ended. Connect again to keep syncing." }); }
      return c.json({ ...base, error: status === 429 ? "Strava's limit was reached. Try again in 15 minutes." : "Strava isn't responding. Try again soon." }, status);
    }
  });

  app.delete("/", async (c) => {
    const sid = session(c), conn = sid ? vault.get(sid) : null;
    if (conn) {
      // Forget it here first, so a Strava outage can't keep someone connected.
      vault.set(sid, null); cache.delete(sid);
      await http("https://www.strava.com/oauth/revoke", {
        method: "POST", signal: AbortSignal.timeout(10_000), body: new URLSearchParams({ token: conn.refresh, token_type_hint: "refresh_token" }),
        headers: { authorization: "Basic " + Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64") },
      }).then((r) => { if (!r.ok) console.error("strava revoke returned", r.status); }).catch((e) => console.error("strava revoke failed:", e.message));
    }
    deleteCookie(c, "sid", { path: "/" });
    return c.json({ ready, connected: false });
  });
  return app;
}
