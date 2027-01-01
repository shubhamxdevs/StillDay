import { input, password, select, confirm } from "@inquirer/prompts";
import { existsSync } from "node:fs";
import {
  connect,
  initialize,
  changeMember,
  emailOK,
  passwordOK,
} from "./database.js";
let db;
const askEmail = async (role, original) =>
  (
    await input({
      message: role + " email",
      default: original,
      validate: (s) => emailOK(s.trim()) || "Enter a valid email.",
    })
  )
    .trim()
    .toLowerCase();
async function askPass(role) {
  while (true) {
    const p = await password({
      message: role + " password (12–128 characters)",
      mask: "*",
      validate: (s) => passwordOK(s) || "Use 12 to 128 characters.",
    });
    if (p === (await password({ message: "Repeat password", mask: "*" })))
      return p;
    console.log("The two passwords differ. Try again.");
  }
}
async function main() {
  console.log(
    "Stillday • Private setup. Enter credentials only on this computer.",
  );
  const env = process.env.DATABASE_URL;
  if (!env && existsSync(".env"))
    throw Error(
      "Check DATABASE_URL in .env or remove the empty file for local mode.",
    );
  if (!env) console.log("Local mode · This album stays on your computer.");
  db = env ? connect(env) : await (await import("./local.js")).localDatabase();
  const {
    rows: [info],
  } = await db.query("SELECT to_regclass('stillday.album') AS album");
  if (info.album) {
    if (!process.argv.includes("--accounts"))
      return console.log(
        "Existing album connected. Nothing reset. Run npm run dev.",
      );
    const { rows } = await db.query(
      "SELECT role,email FROM stillday.members ORDER BY role",
    );
    const account = await select({
      message: "Manage account",
      choices: rows.map((r) => ({ value: r, name: r.role + " · " + r.email })),
    });
    const email = await askEmail(account.role, account.email),
      pass = await askPass(account.role);
    if (
      !(await confirm({
        message: "Update " + account.role + " and sign it out on all devices?",
        default: false,
      }))
    )
      return;
    await changeMember(db, account.role, email, pass);
    return console.log("Updated. The other account and photos are unchanged.");
  }
  if (process.argv.includes("--accounts"))
    throw Error("Run npm run setup first.");
  const zone = "Asia/Kolkata",
    start = "2027-01-01";
  console.log("Day 1 · 1 January 2027 · India time");
  const owner = {
    email: await askEmail("Owner (uploads)"),
    pass: await askPass("Owner"),
  };
  const viewer = {
    email: await askEmail("Viewer (read only)"),
    pass: await askPass("Viewer"),
  };
  if (owner.email === viewer.email || owner.pass === viewer.pass)
    throw Error("Choose two different email addresses and passwords.");
  if (
    !(await confirm({ message: "Create this private album?", default: true }))
  ) {
    process.exitCode = 1;
    return;
  }

  await initialize(db, start, zone, owner, viewer);
  console.log("Ready. Run npm run dev.");
}
await main()
  .catch((e) => {
    const known = [
      "Check DATABASE_URL",
      "Stop Stillday",
      "Paste only",
      "Choose two",
      "Run npm",
      "Choose different",
    ];
    console.error(
      e.name === "ExitPromptError"
        ? "Cancelled."
        : known.some((x) => e.message.startsWith(x))
          ? e.message
          : e.code === "23505"
            ? "This email is already in use."
            : "Setup failed (" +
              (e.code || e.name) +
              (process.env.DATABASE_URL
                ? "). Check the database connection and permissions."
                : "). Check access to your home folder."),
    );
    process.exitCode = 1;
  })
  .finally(() => db?.end());
