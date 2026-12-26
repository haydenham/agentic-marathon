import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";

/** Strava access for one signed-in browser. The database step swaps the file for a table keyed by user. */
export interface Connection { athleteId: number; name: string; access: string; refresh: string; expiresAt: number }
export interface Vault { get(id: string): Connection | null; set(id: string, c: Connection | null): void }

export function seal(value: unknown, key: Buffer) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
export function unseal(text: string, key: Buffer) {
  const b = Buffer.from(text, "base64"), d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
}

export function fileVault(dir: string, keyHex: string): Vault {
  const key = Buffer.from(keyHex, "hex");
  if (key.length !== 32) throw new Error("TOKEN_KEY must be 64 hex characters.");
  const file = `${dir}/strava.json`;
  let rows: Record<string, string> = {};
  try { rows = JSON.parse(readFileSync(file, "utf8")); } catch { /* first run */ }
  // Only a hash of the cookie is stored, so the file alone can't be used to sign in.
  const row = (id: string) => createHash("sha256").update(id).digest("hex");
  return {
    get(id) { try { return rows[row(id)] ? unseal(rows[row(id)], key) : null; } catch { return null; } },
    set(id, c) {
      if (c) rows[row(id)] = seal(c, key); else delete rows[row(id)];
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(file + ".tmp", JSON.stringify(rows), { mode: 0o600 });
      renameSync(file + ".tmp", file);
    },
  };
}
