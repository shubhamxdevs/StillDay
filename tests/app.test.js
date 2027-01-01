import { localDatabase } from "../server/local.js";
import { dayLimit, migrate } from "../server/database.js";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { stamp, dayNum } from "../src/photos.js";
import {
  initialize,
  changeMember,
  connect,
  validStart,
  localDay,
} from "../server/database.js";
import { createApp } from "../server/api.js";
import sharp from "sharp";

test("365 consecutive dates, including a leap day", () => {
  assert.equal(stamp("2027-01-01", 365), "2027-12-31");
  assert.equal(stamp("2024-01-01", 60), "2024-02-29");
  assert.equal(validStart("2026-02-29", "UTC"), false);
  for (let n = 1; n <= 365; n++)
    assert.equal(dayNum("2027-01-01", stamp("2027-01-01", n)), n);
});
const url = process.env.STILLDAY_TEST_DATABASE;
test("two roles, photo boundaries, conflict protection and revocation", async (t) => {
  if (url) {
    const u = new URL(url);
    assert.ok(
      ["localhost", "127.0.0.1"].includes(u.hostname) &&
        u.pathname === "/stillday_test",
      "Use a fresh disposable local stillday_test database.",
    );
  }
  const db = url ? connect(url) : await localDatabase("memory://");
  t.after(() => db.end());
  const owner = { email: "a@example.test", pass: randomUUID() },
    viewer = { email: "b@example.test", pass: randomUUID() };
  const start = stamp(localDay("UTC"), -363);
  await initialize(db, start, "UTC", owner, viewer);
  const app = createApp(db, { secure: false });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => server.close());
  const call = async (path, opts = {}) => {
    const { method = "GET", cookie = "", body, rev, status = 200 } = opts;
    const headers = {
      "X-Stillday": "1",
      "Content-Type": Buffer.isBuffer(body) ? "image/jpeg" : "application/json",
      Cookie: cookie,
    };
    if (rev) headers["If-Match"] = rev;
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/" + path,
      {
        method,
        headers,
        body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
      },
    );
    assert.equal(
      res.status,
      status,
      path + " " + method + " got " + res.status,
    );
    return res;
  };
  async function login(u, status = 200) {
    const res = await call("login", {
      method: "POST",
      status,
      body: { email: u.email, password: u.pass, role: "owner" },
    });
    return res.headers.get("set-cookie")?.split(";")[0];
  }
  await login({ email: "c@example.test", pass: randomUUID() }, 401);
  await call("photo/1", { status: 401 });
  const a = await login(owner),
    b = await login(viewer);
  const snap = async (cookie) => (await call("album", { cookie })).json();
  assert.equal((await snap(b)).user.role, "viewer");
  const body = await sharp({
    create: { width: 640, height: 480, channels: 3, background: "#a0b9ae" },
  })
    .withMetadata()
    .jpeg()
    .toBuffer();
  const put = (cookie, day, status, raw = body, rev) =>
    call("photo/" + day, { cookie, method: "PUT", body: raw, status, rev });
  await put(b, 1, 403);
  await put(a, 366, 400);
  await put(a, 1, 413, Buffer.alloc(1200000));
  await put(a, 1, 422, Buffer.from("wrong type"));
  const first = await (await put(a, 1, 200)).json();
  await put(a, 1, 409);
  const second = await (await put(a, 1, 200, body, first.revision)).json();
  await put(a, 1, 409, body, first.revision);
  await db.query("UPDATE stillday.album SET start_date=$1", [
    stamp(localDay("UTC"), -1),
  ]);
  assert.equal((await snap(a)).user.available, 3);
  await put(a, 4, 400);
  await put(a, 3, 200);
  await put(a, 2, 200);
  assert.deepEqual(
    (await snap(b)).photos.map((p) => p.day),
    [1, 2, 3],
  );
  await db.query("UPDATE stillday.album SET start_date=$1", [start]);
  await put(a, 365, 200);
  const res = await call("photo/1", { cookie: b });
  assert.match(res.headers.get("cache-control"), /no-store/);
  const image = Buffer.from(await res.arrayBuffer());
  assert.ok(image.length < 1200000 && image.length === second.bytes);
  assert.equal((await sharp(image).metadata()).exif, undefined);
  const del = (cookie, rev, status) =>
    call("photo/1", { cookie, method: "DELETE", rev, status });
  await del(b, second.revision, 403);
  await del(a, first.revision, 409);
  await del(a, second.revision, 200);
  assert.equal((await snap(b)).photos.length, 3);
  await changeMember(db, "viewer", "new@example.test", randomUUID());
  assert.equal((await snap(b)).user, null);
  assert.equal((await snap(a)).user.role, "owner");
  await call("logout", { cookie: a, method: "POST" });
  await call("photo/365", { cookie: a, status: 401 });
});
test("January 1 starts at day one and changes at midnight in India", () => {
  const available = (iso) =>
    dayLimit("2027-01-01", "Asia/Kolkata", new Date(iso));
  assert.equal(available("2026-12-31T18:30Z"), 1);
  assert.equal(available("2027-01-01T18:29Z"), 1);
  assert.equal(available("2027-01-01T18:30Z"), 2);
  assert.equal(available("2027-01-03T00:00Z"), 3);
  assert.equal(available("2028-01-03T00:00Z"), 365);
});

import { openingDay, missedDays } from "../src/photos.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("an empty album opens on January 1 and missing dates exclude today", () => {
  const user = { start: "2027-01-01", available: 4, today: "2027-01-04" };
  assert.equal(openingDay({ user, photos: [] }), 1);
  assert.equal(openingDay({ user, photos: [{ day: 1 }] }), 4);
  assert.deepEqual(missedDays(user, [{ day: 1 }]), [3, 2]);
  assert.deepEqual(
    missedDays({ ...user, available: 1, today: user.start }, []),
    [],
  );
});
test("local files survive restart and migrate with no sessions or overwrites", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "stillday-"));
  t.after(() => rm(dir, { force: true, recursive: true }));
  let db = await localDatabase(dir);
  try {
    await initialize(
      db,
      "2020-01-01",
      "Asia/Kolkata",
      { email: "a@example.test", pass: randomUUID() },
      { email: "b@example.test", pass: randomUUID() },
    );
    await db.query(
      "INSERT INTO stillday.sessions VALUES('test','owner',now())",
    );
    await db.query(
      "INSERT INTO stillday.frames(day,revision,photo,thumb) VALUES(2,$1,$2,$3)",
      [randomUUID(), Buffer.from([0, 200, 80]), Buffer.from([255, 1])],
    );
    await assert.rejects(() => localDatabase(dir), /Stop Stillday/);
  } finally {
    await db.end();
  }
  db = await localDatabase(dir);
  const target = await localDatabase("memory://");
  try {
    assert.equal(await migrate(db, target), 1);
    await assert.rejects(() => migrate(db, target), { code: "42P06" });
    const {
      rows: [photo],
    } = await target.query("select * from stillday.frames");
    assert.equal(photo.day, 2);
    assert.deepEqual([...photo.photo], [0, 200, 80]);
    assert.deepEqual([...photo.thumb], [255, 1]);
    assert.equal(
      (await target.query("select * from stillday.sessions")).rowCount,
      0,
    );
    const accounts = "select * from stillday.members order by role";
    assert.deepEqual(
      (await target.query(accounts)).rows,
      (await db.query(accounts)).rows,
    );
  } finally {
    await db.end();
    await target.end();
  }
});
