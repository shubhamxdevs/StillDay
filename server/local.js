import { PGlite } from "@electric-sql/pglite";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  existsSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  unlinkSync,
} from "node:fs";
export const folder = join(homedir(), ".stillday", "2027");
export const hasLocal = () => existsSync(join(folder, "PG_VERSION"));

function adapter(client) {
  return {
    local: true,
    async query(sql, params = []) {
      const result = await client.query(sql, params);
      return { ...result, rowCount: result.affectedRows || result.rows.length };
    },
    exec: (sql) => client.exec(sql),
    transaction: (fn) => client.transaction((tx) => fn(adapter(tx))),
  };
}

function lock(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, ".stillday-lock");
  if (existsSync(file)) {
    const pid = Number(readFileSync(file, "utf8"));
    if (!Number.isSafeInteger(pid) || pid < 1)
      throw Error("Check the local database lock.");
    try {
      process.kill(pid, 0);
      throw Error("Stop Stillday with Ctrl+C before continuing.");
    } catch (e) {
      if (e.code !== "ESRCH") throw e;
    }
    unlinkSync(file);
  }
  writeFileSync(file, String(process.pid), { flag: "wx", mode: 0o600 });
  const release = () => {
    process.off("exit", release);
    if (existsSync(file) && readFileSync(file, "utf8") === String(process.pid))
      unlinkSync(file);
  };
  process.once("exit", release);
  return release;
}
export async function localDatabase(path = folder) {
  const release = path === "memory://" ? () => {} : lock(path);
  try {
    const client = new PGlite(path);
    await client.waitReady;
    return {
      ...adapter(client),
      async end() {
        await client.close();
        release();
      },
    };
  } catch (e) {
    release();
    throw e;
  }
}
