import "dotenv/config";
import pg from "pg";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";

export const digest = (token) =>
  createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("hex");
export const emailOK = (s) =>
  typeof s === "string" &&
  s.length <= 254 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const passwordOK = (s) =>
  typeof s === "string" && s.length >= 12 && s.length <= 128;
const derive = (value, salt) =>
  promisify(scrypt)(value, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  });
export async function hashPassword(pass) {
  if (!passwordOK(pass)) throw Error("Use a password of 12 to 128 characters.");
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(pass, salt)).toString("hex");
}
export async function matches(pass, hash) {
  const [salt, expected] = (hash || "empty:").split(":");
  const key = await derive(pass, salt);
  return !!expected && timingSafeEqual(key, Buffer.from(expected, "hex"));
}
export function connect(url = process.env.DATABASE_URL) {
  const parsed = new URL(url);
  if (!["postgres:", "postgresql:"].includes(parsed.protocol))
    throw Error("Invalid database URL");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)) {
    parsed.searchParams.set("sslmode", "verify-full");
    parsed.searchParams.delete("uselibpqcompat");
  }
  const pool = new pg.Pool({
    connectionString: parsed.toString(),
    max: 5,
    connectionTimeoutMillis: 30000,
    idleTimeoutMillis: 15000,
    statement_timeout: 30000,
    allowExitOnIdle: true,
  });
  pool.on("error", (e) =>
    console.error("Database connection interrupted", e.code || e.name),
  );
  return pool;
}
export async function transaction(db, fn) {
  if (db.local) return db.transaction(fn);
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const value = await fn(c);
    await c.query("COMMIT");
    return value;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
export const localDay = (zone, now = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
export function validStart(start, zone) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(start) &&
    Number.isFinite(Date.parse(start)) &&
    new Date(start).toISOString().slice(0, 10) === start &&
    start >= "1900-01-01" &&
    start <= localDay(zone)
  );
}
export function dayLimit(start, zone, now) {
  return Math.min(
    365,
    Math.max(
      0,
      1 + (Date.parse(localDay(zone, now)) - Date.parse(start)) / 86400000,
    ),
  );
}
export async function initialize(db, start, zone, owner, viewer) {
  if (
    !validStart(start, zone) ||
    !emailOK(owner.email) ||
    !emailOK(viewer.email) ||
    owner.email.toLowerCase() === viewer.email.toLowerCase() ||
    owner.pass === viewer.pass
  )
    throw Error("Check dates, accounts and separate passwords.");
  const a = await hashPassword(owner.pass),
    b = await hashPassword(viewer.pass);
  await transaction(db, async (c) => {
    await createSchema(c);
    await c.query(
      "INSERT INTO stillday.album(start_date,zone) VALUES ($1,$2)",
      [start, zone],
    );
    await c.query(
      "INSERT INTO stillday.members VALUES ('owner',$1,$2),('viewer',$3,$4)",
      [owner.email.toLowerCase(), a, viewer.email.toLowerCase(), b],
    );
  });
}
export async function changeMember(db, role, email, pass) {
  if (!["owner", "viewer"].includes(role) || !emailOK(email))
    throw Error("Invalid account");
  const passhash = await hashPassword(pass);
  await transaction(db, async (c) => {
    const {
      rows: [other],
    } = await c.query(
      "SELECT password_hash FROM stillday.members WHERE role<>$1 FOR UPDATE",
      [role],
    );
    if (await matches(pass, other.password_hash))
      throw Error("Choose different passwords.");
    await c.query(
      "UPDATE stillday.members SET email=$2,password_hash=$3 WHERE role=$1",
      [role, email.toLowerCase(), passhash],
    );
    await c.query("DELETE FROM stillday.sessions WHERE role=$1", [role]);
  });
}
// Copy one image at a time. A non-empty destination schema fails on CREATE,
// and any failure rolls back the entire remote album.
export async function migrate(source, target) {
  const {
    rows: [album],
  } = await source.query(
    "SELECT start_date::text AS start,zone FROM stillday.album",
  );
  const { rows: members } = await source.query(
    "SELECT role,email,password_hash FROM stillday.members",
  );
  if (!album || members.length !== 2) throw Error("Incomplete local album");
  const { rows: days } = await source.query(
    "SELECT day FROM stillday.frames ORDER BY day",
  );
  return transaction(target, async (c) => {
    await createSchema(c);
    await c.query(
      "INSERT INTO stillday.album(start_date,zone) VALUES ($1,$2)",
      [album.start, album.zone],
    );
    for (const member of members)
      await c.query("INSERT INTO stillday.members VALUES ($1,$2,$3)", [
        member.role,
        member.email,
        member.password_hash,
      ]);
    for (const { day } of days) {
      const {
        rows: [row],
      } = await source.query(
        "SELECT revision,photo,thumb,updated::text AS updated FROM stillday.frames WHERE day=$1",
        [day],
      );
      await c.query(
        "INSERT INTO stillday.frames(day,revision,photo,thumb,updated) VALUES ($1,$2,$3,$4,$5)",
        [
          day,
          row.revision,
          Buffer.from(row.photo),
          Buffer.from(row.thumb),
          row.updated,
        ],
      );
    }
    return days.length;
  });
}

async function createSchema(c) {
  const sql = `
      CREATE SCHEMA stillday;
      CREATE TABLE stillday.album (
        singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton), start_date date NOT NULL, zone text NOT NULL);
      CREATE TABLE stillday.members (
        role text PRIMARY KEY CHECK (role IN ('owner','viewer')),
        email text UNIQUE NOT NULL CHECK (email=lower(email)), password_hash text NOT NULL);
      CREATE TABLE stillday.sessions (
        digest text PRIMARY KEY, role text NOT NULL REFERENCES stillday.members(role), expires timestamptz NOT NULL);
      CREATE TABLE stillday.frames (
        day smallint PRIMARY KEY CHECK (day BETWEEN 1 AND 365), revision uuid NOT NULL,
        photo bytea NOT NULL CHECK (octet_length(photo) BETWEEN 1 AND 1199999),
        thumb bytea NOT NULL CHECK (octet_length(thumb) BETWEEN 1 AND 49999),
        bytes integer GENERATED ALWAYS AS (octet_length(photo)) STORED,
        updated timestamptz NOT NULL DEFAULT now());
    `;
  return c.local ? c.exec(sql) : c.query(sql);
}
