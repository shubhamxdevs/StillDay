import express from "express";
import helmet from "helmet";
import cookies from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import {
  digest,
  newToken,
  matches,
  emailOK,
  passwordOK,
  dayLimit,
  localDay,
  transaction,
} from "./database.js";

const lifetime = 30 * 86400000;
const limit = 1200000;
const meta = "day, revision, bytes";
const fail = (res, status, error) => res.status(status).json({ error });
const conflict = (res) =>
  fail(res, 409, "This day changed on another device. Refresh before editing.");
async function convert(buffer) {
  const photo = sharp(buffer, {
    limitInputPixels: 16000000,
    failOn: "warning",
  });
  const info = await photo.metadata();
  if (!["jpeg", "png", "webp"].includes(info.format) || (info.pages || 1) > 1)
    throw Error();
  const original = photo.rotate().flatten({ background: "#ffffff" }).resize({
    width: 2048,
    height: 2048,
    fit: "inside",
    withoutEnlargement: true,
  });
  const compress = async (img, qualities, max) => {
    for (const quality of qualities) {
      const out = await img
        .clone()
        .jpeg({ quality, progressive: true })
        .toBuffer();
      if (out.length < max) return out;
    }
    throw Error();
  };
  const full = await compress(original, [92, 83, 72, 58, 42, 30], limit);
  const small = await compress(
    sharp(full).resize(300, 300, { fit: "inside", withoutEnlargement: true }),
    [78, 58, 38],
    50000,
  );
  return { full, small };
}
export function createApp(db, { secure = true, trust = 0 } = {}) {
  const app = express();
  if (trust) app.set("trust proxy", trust);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "img-src": ["'self'", "blob:", "data:"],
          "default-src": ["'self'"],
          "frame-ancestors": ["'none'"],
          "upgrade-insecure-requests": secure ? [] : null,
        },
      },
      strictTransportSecurity: secure ? undefined : false,
    }),
  );
  const cookie = secure ? "__Host-stillday" : "stillday";
  const options = { httpOnly: true, secure, sameSite: "lax", path: "/" };
  app.get("/health", (_, res) => res.json({ ok: true }));
  app.use("/api", cookies(), (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    if (
      !["GET", "HEAD"].includes(req.method) &&
      (req.get("X-Stillday") !== "1" ||
        req.get("Sec-Fetch-Site") === "cross-site")
    )
      return fail(res, 403, "Use the app to continue.");
    next();
  });
  app.post(
    "/api/login",
    rateLimit({
      windowMs: 900000,
      limit: 15,
      skipSuccessfulRequests: true,
      legacyHeaders: false,
      message: { error: "Please wait 15 minutes before trying again." },
    }),
    express.json({ limit: "3kb" }),
    async (req, res) => {
      const email = String(req.body?.email || "")
          .toLowerCase()
          .trim(),
        pass = req.body?.password;
      const denied = () => fail(res, 401, "Check your email and password.");
      if (!emailOK(email) || !passwordOK(pass)) return denied();
      const {
        rows: [u],
      } = await db.query(
        "SELECT role,password_hash FROM stillday.members WHERE email=$1",
        [email],
      );
      if (!(await matches(pass, u?.password_hash))) return denied();
      const token = newToken();
      const ok = await transaction(db, async (c) => {
        const locked = await c.query(
          "SELECT role FROM stillday.members WHERE role=$1 AND password_hash=$2 FOR SHARE",
          [u.role, u.password_hash],
        );
        if (!locked.rowCount) return false;
        await c.query(
          "DELETE FROM stillday.sessions WHERE expires<=now() OR digest=$1",
          [digest(req.cookies[cookie] || "")],
        );
        await c.query(
          "INSERT INTO stillday.sessions VALUES ($1,$2,now()+interval '30 days')",
          [digest(token), u.role],
        );
        return true;
      });
      if (!ok) return denied();
      res
        .cookie(cookie, token, { ...options, maxAge: lifetime })
        .json({ role: u.role, email });
    },
  );
  app.post("/api/logout", async (req, res) => {
    const token = req.cookies[cookie];
    if (token)
      await db.query("DELETE FROM stillday.sessions WHERE digest=$1", [
        digest(token),
      ]);
    res.clearCookie(cookie, options).json({ ok: true });
  });
  app.use("/api", async (req, res, next) => {
    const token = req.cookies[cookie];
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      const {
        rows: [user],
      } = await db.query(
        `SELECT m.role, m.email,a.start_date::text AS start,a.zone
        FROM stillday.sessions s JOIN stillday.members m USING(role) CROSS JOIN stillday.album a
        WHERE s.digest=$1 AND s.expires>now()`,
        [digest(token)],
      );
      if (user) {
        const now = new Date();
        req.user = {
          ...user,
          local: !!db.local,
          today: localDay(user.zone, now),
          available: dayLimit(user.start, user.zone, now),
        };
      }
    }
    if (!req.user) {
      if (req.path === "/album" && req.method === "GET")
        return res.json({ user: null });
      return fail(res, 401, "Sign in again.");
    }
    if (!["GET", "HEAD"].includes(req.method) && req.user.role !== "owner")
      return fail(res, 403, "Only the owner can change photos.");
    next();
  });
  app.get("/api/album", async (req, res) => {
    const { rows } = await db.query(
      "SELECT " + meta + " FROM stillday.frames ORDER BY day",
    );
    res.json({ user: req.user, photos: rows });
  });
  app.param("day", (req, res, next, value) => {
    if (!/^[1-9]\d{0,2}$/.test(value) || Number(value) > req.user.available)
      return fail(res, 400, "Choose a day in your album up to today.");
    req.day = Number(value);
    next();
  });
  app.get("/api/photo/:day", async (req, res) => {
    const field = req.query.thumb === "1" ? "thumb" : "photo";
    const {
      rows: [row],
    } = await db.query(
      "SELECT " + field + " AS data FROM stillday.frames WHERE day=$1",
      [req.day],
    );
    if (!row) return fail(res, 404, "No photo for this day.");
    res.type("image/jpeg").send(Buffer.from(row.data));
  });
  app.put(
    "/api/photo/:day",
    express.raw({
      type: ["image/jpeg", "image/webp", "image/png"],
      limit: limit - 1,
    }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        return fail(res, 415, "Choose a JPEG, WebP or PNG.");
      const rev = req.get("If-Match");
      if (rev && !/^[a-f0-9-]{36}$/.test(rev)) return conflict(res);
      let files;
      try {
        files = await convert(req.body);
      } catch {
        return fail(
          res,
          422,
          "Couldn’t read this photo. Try another JPEG or PNG.",
        );
      }
      const args = [req.day, randomUUID(), files.full, files.small];
      const query = rev
        ? "UPDATE stillday.frames SET revision=$2, photo=$3, thumb=$4, updated=now() WHERE day=$1 AND revision=$5"
        : "INSERT INTO stillday.frames(day,revision,photo,thumb) VALUES($1,$2,$3,$4) ON CONFLICT(day) DO NOTHING";
      if (rev) args.push(rev);
      const {
        rows: [result],
      } = await db.query(query + " RETURNING " + meta, args);
      return result ? res.json(result) : conflict(res);
    },
  );
  app.delete("/api/photo/:day", async (req, res) => {
    const rev = req.get("If-Match");
    if (!rev || !/^[a-f0-9-]{36}$/.test(rev)) return conflict(res);
    const deleted = await db.query(
      "DELETE FROM stillday.frames WHERE day=$1 AND revision=$2",
      [req.day, rev],
    );
    return deleted.rowCount ? res.json({ ok: true }) : conflict(res);
  });
  app.use("/api", (_, res) => fail(res, 404, "Unknown endpoint."));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.status === 413)
      return fail(res, 413, "Each uploaded photo must be under 1.2 MB.");
    if (err.status && err.status < 500)
      return fail(res, 400, "Invalid request.");
    console.error("Request failed", err.code || err.name);
    fail(res, 503, "Album unavailable. Check the connection and retry.");
  });
  return app;
}
