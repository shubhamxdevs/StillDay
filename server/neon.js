import { password, confirm } from "@inquirer/prompts";
import { existsSync, writeFileSync } from "node:fs";
import { connect, migrate } from "./database.js";
import { localDatabase, hasLocal } from "./local.js";
let source,
  target,
  committed = false;
try {
  if (process.env.DATABASE_URL || existsSync(".env"))
    throw Error(
      "A connection is already configured. Check .env before migrating.",
    );
  if (!hasLocal())
    throw Error("Create a local album with npm run setup first.");
  source = await localDatabase();
  const url = (
    await password({ message: "Paste your new Neon connection URL", mask: "*" })
  ).trim();
  if (!/^postgres(ql)?:\/\/[^\s"']+$/i.test(url))
    throw Error("Enter only the database URL.");
  target = connect(url);
  const {
    rows: [row],
  } = await target.query(
    "SELECT to_regnamespace('stillday') IS NOT NULL AS used",
  );
  if (row.used)
    throw Error("Destination already has a Stillday schema. Nothing changed.");
  const {
    rows: [{ count }],
  } = await source.query("SELECT count(*) FROM stillday.frames");
  if (
    await confirm({
      message:
        "Copy both accounts and " +
        count +
        " photos and switch to this database? Local backup will stay on disk.",
      default: false,
    })
  ) {
    const n = await migrate(source, target);
    committed = true;
    writeFileSync(".env", 'DATABASE_URL="' + url + '"\n', {
      flag: "wx",
      mode: 0o600,
    });
    console.log(
      n +
        " photos and both accounts copied. Run npm run dev and sign in again.",
    );
  }
} catch (e) {
  console.error(
    committed
      ? "Copy completed. Save the same URL as DATABASE_URL in .env before restarting."
      : e.name === "ExitPromptError"
        ? "Cancelled."
        : /^(A connection|Create a local|Destination already|Stop Stillday|Enter only)/.test(
              e.message,
            )
          ? e.message
          : "Migration failed (" +
            (e.code || e.name) +
            "). Local data is unchanged. Check the destination before retrying.",
  );
  process.exitCode = 1;
} finally {
  await Promise.all([source?.end(), target?.end()]);
}
