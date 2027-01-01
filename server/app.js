import { connect } from "./database.js";
import { createApp } from "./api.js";
import express from "express";
import { existsSync } from "node:fs";
const dev = process.argv.includes("--dev");
if (!dev && !process.env.DATABASE_URL) {
  console.error(
    "Production needs DATABASE_URL. For local use, run npm run dev.",
  );
  process.exit(1);
}
if (dev) await (await import("vite")).build();
if (!existsSync("dist/index.html")) throw Error("Run npm run build first.");
const db = process.env.DATABASE_URL
  ? connect()
  : await (await import("./local.js")).localDatabase();
if (db.local) {
  const {
    rows: [state],
  } = await db.query("SELECT to_regclass('stillday.album') AS album");
  if (!state.album) {
    await db.end();
    console.error("First run: npm run setup");
    process.exit(1);
  }
  console.log("Local album on this computer");
}
const app = createApp(db, {
  secure: !dev,
  trust: Number(process.env.TRUST_PROXY_HOPS) || 0,
});
app.use(
  express.static("dist", {
    setHeaders(res, file) {
      res.set(
        "Cache-Control",
        file.includes("assets/")
          ? "public,max-age=31536000,immutable"
          : "no-cache",
      );
    },
  }),
);
const port = Number(process.env.PORT || 5188);
const server = app.listen(port, dev ? "127.0.0.1" : "0.0.0.0", () =>
  console.log(
    dev
      ? "Stillday · http://localhost:" + port
      : "Stillday ready on port " + port,
  ),
);
const stop = () => server.close(() => db.end());
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
