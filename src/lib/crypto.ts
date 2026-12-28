import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

let cached: Buffer | undefined;

/** 32-byte key from APP_KEY; in development one is generated once in data/.key. */
function key(): Buffer {
  if (cached) return cached;
  let raw = process.env.APP_KEY;
  if (!raw) {
    if (process.env.NODE_ENV === "production" && !process.env.ALLOW_LOCAL_KEY)
      throw new Error("Falta a variável APP_KEY (openssl rand -base64 32).");
    if (!existsSync("data/.key")) {
      mkdirSync("data", { recursive: true });
      writeFileSync("data/.key", randomBytes(32).toString("base64"), { mode: 0o600, flag: "wx" });
    }
    raw = readFileSync("data/.key", "utf8").trim();
  }
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32) throw new Error("APP_KEY tem de ter 32 bytes em base64.");
  return (cached = buf);
}

/** A separate 32-byte secret for another purpose, so the data key itself is never reused. */
export const deriveSecret = (label: string) => createHmac("sha256", key()).update(label).digest();

export function encryptBytes(data: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

export function decryptBytes(data: Buffer): Buffer {
  const d = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
  d.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([d.update(data.subarray(28)), d.final()]);
}

const PREFIX = "enc1:";

export const encryptText = (s: string) => PREFIX + encryptBytes(Buffer.from(s, "utf8")).toString("base64");

export const decryptText = (s: string) =>
  s.startsWith(PREFIX) ? decryptBytes(Buffer.from(s.slice(PREFIX.length), "base64")).toString("utf8") : s;

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((ok, fail) =>
    scrypt(password, salt, 64, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? fail(e) : ok(k))),
  );

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}.${(await derive(password, salt)).toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(".");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await derive(password, Buffer.from(salt, "base64"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export const newToken = () => randomBytes(32).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Keyed hash, to find a row again without storing what identifies it in clear. */
export const blindIndex = (value: string) => createHmac("sha256", key()).update(value).digest("hex");
