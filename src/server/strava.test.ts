import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { beforeEach, expect, it } from "vitest";
import { addDays, toIso } from "../shared/dates";
import { mergeLogs, type RunLog } from "../shared/runs";
import { stravaRoutes } from "./strava";
import { fileVault, type Vault } from "./vault";

const KEY = "ab".repeat(32), today = toIso(new Date()), from = addDays(today, -7);
let dir: string, vault: Vault, calls: { url: string; init?: any }[], reply: (url: string) => Response, app: ReturnType<typeof stravaRoutes>;
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
const grant = (n: number, expiresIn = 21600) => ({ access_token: `access${n}`, refresh_token: `refresh${n}`, expires_at: Math.floor(Date.now() / 1000) + expiresIn, athlete: { id: 7, firstname: "Sam", lastname: "Lee" } });
const run = (over = {}) => ({ id: 1, sport_type: "Run", name: "Morning", distance: 8046.72, moving_time: 2700, start_date_local: `${today}T06:30:00Z`, average_heartrate: 141.6, total_elevation_gain: 30, ...over });

beforeEach(() => {
  dir = mkdtempSync(tmpdir() + "/vault-"); vault = fileVault(dir, KEY); calls = [];
  const http = (async (url: any, init: any) => { calls.push({ url: String(url), init }); return reply(String(url)); }) as typeof fetch;
  app = stravaRoutes({ clientId: "123", clientSecret: "shh", appUrl: "http://localhost:5199", apiBase: "https://strava.test" }, vault, http);
});
const cookies = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ");
async function connect(expiresIn?: number) {
  reply = () => json(grant(1, expiresIn));
  const a = await app.request("/connect"), state = new URL(a.headers.get("location")!).searchParams.get("state");
  const b = await app.request(`/callback?code=abc&scope=read,activity:read_all&state=${state}`, { headers: { cookie: cookies(a) } });
  expect(b.headers.get("location")).toBe("http://localhost:5199/?strava=connected");
  expect(b.headers.getSetCookie().find((c) => c.startsWith("sid="))).toMatch(/HttpOnly.*SameSite=Lax/);
  calls = [];
  return cookies(b);
}
const runs = (cookie: string, q = "") => app.request(`/runs?from=${from}${q}`, { headers: { cookie } });

it("connects, loads only runs, and keeps secrets out of the file and the reply", async () => {
  const cookie = await connect();
  reply = () => json([run(), run({ id: 2, sport_type: "Ride" }), run({ id: 3, start_date_local: `${addDays(from, -1)}T09:00:00Z` })]);
  const text = await (await runs(cookie)).text();
  expect(JSON.parse(text)).toEqual({ ready: true, connected: true, name: "Sam Lee", runs: [{ id: "1", date: today, name: "Morning", miles: 5, sec: 2700, hr: 142, climbFt: 98 }] });
  expect(text).not.toMatch(/access1|refresh1|shh/);
  expect(calls[0].init.headers.authorization).toBe("Bearer access1");
  const disk = readFileSync(dir + "/strava.json", "utf8");
  for (const secret of ["access1", "refresh1", "Morning", cookie.split("=")[1]]) expect(disk).not.toContain(secret);
});
it("rejects a forged or replayed sign-in", async () => {
  reply = () => json(grant(1));
  for (const cookie of ["", "strava_state=other"]) expect((await app.request("/callback?code=abc&scope=activity:read&state=x", { headers: { cookie } })).headers.get("location")).toMatch(/expired/);
  expect(calls).toHaveLength(0);
});
it("explains a declined or partial permission", async () => {
  for (const [q, want] of [["error=access_denied", "denied"], ["code=a&scope=read", "scope"]]) {
    const a = await app.request("/connect"), state = new URL(a.headers.get("location")!).searchParams.get("state");
    expect((await app.request(`/callback?${q}&state=${state}`, { headers: { cookie: cookies(a) } })).headers.get("location")).toContain(want);
  }
});
it("refreshes an expired token once, even with two tabs, and keeps the new one", async () => {
  const cookie = await connect(-10);
  reply = (u) => (u.includes("oauth/token") ? json(grant(2)) : json([run()]));
  await Promise.all([runs(cookie), runs(cookie)]);
  expect(calls.filter((c) => c.url.includes("oauth/token"))).toHaveLength(1);
  expect(calls.find((c) => c.url.includes("activities"))!.init.headers.authorization).toBe("Bearer access2");
  expect(vault.get(cookie.split("=")[1])!.refresh).toBe("refresh2");
});
it("caches briefly and doesn't call Strava on every page load", async () => {
  const cookie = await connect(); reply = () => json([run()]);
  await runs(cookie); await runs(cookie); await runs(cookie, "&force=1");
  expect(calls).toHaveLength(1);
});
it("keeps strangers out", async () => {
  await connect();
  expect(await (await runs("sid=guess")).json()).toEqual({ ready: true, connected: false });
  expect(calls).toHaveLength(0);
});
it("handles revoked access, rate limits and outages", async () => {
  const cookie = await connect();
  reply = () => json({}, 429); expect((await runs(cookie)).status).toBe(429);
  reply = () => json({}, 500); expect((await runs(cookie)).status).toBe(502);
  expect(vault.get(cookie.split("=")[1])).not.toBeNull();
  reply = () => json({}, 401); expect(await (await runs(cookie)).json()).toMatchObject({ connected: false });
  expect(vault.get(cookie.split("=")[1])).toBeNull();
});
it("disconnects here even if Strava is down", async () => {
  const cookie = await connect(); reply = () => { throw new Error("down"); };
  expect((await app.request("/", { method: "DELETE", headers: { cookie } })).status).toBe(200);
  expect(calls[0].url).toContain("/oauth/revoke");
  expect(vault.get(cookie.split("=")[1])).toBeNull();
});
it("lets typed entries win and adds up double days", () => {
  const typed = (o: Partial<RunLog>): RunLog => ({ done: true, miles: 6, sec: null, effort: 3, note: "", source: "manual", ...o });
  const s = (date: string, miles: number) => ({ id: date + miles, date, name: "", miles, sec: 600, hr: null, climbFt: null });
  const m = mergeLogs({ a: typed({}), b: typed({ done: false, miles: null, note: "windy", source: "strava" }), c: typed({ done: false, miles: null, source: "strava" }) }, [s("a", 5), s("b", 3.1), s("b", 2.05)]);
  expect(m.a.miles).toBe(6);
  expect(m.b).toMatchObject({ miles: 5.15, sec: 1200, note: "windy", source: "strava" });
  expect(m.c).toBeUndefined();
});
