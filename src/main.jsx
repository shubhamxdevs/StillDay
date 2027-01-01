import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Camera,
  Images,
  Columns2,
  Download,
  LogOut,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Trash2,
  LockKeyhole,
  Check,
  Plus,
  Settings2,
  X,
  ImagePlus,
  CalendarDays,
  Eye,
  EyeOff,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "@fontsource/newsreader/400.css";
import "@fontsource/newsreader/400-italic.css";
import Dates from "./Dates";
import { openingDay, request, label, stamp, src } from "./photos";
import Compare, { Photo } from "./Compare";
import Import from "./Import";
import "./style.css";

const views = [
  ["Day", Camera],
  ["Album", Images],
  ["Compare", Columns2],
];
let installation;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installation = e;
});
const channel =
  "BroadcastChannel" in window ? new BroadcastChannel("stillday-access") : null;
const Brand = () => (
  <span className="brand">
    <img src="/mark.svg" alt="" />
    Stillday
  </span>
);
function Login({ enter }) {
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [visible, toggle] = useState(false);
  async function login(e) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    wait(true);
    fail("");
    try {
      await request("login", "POST", form);
      channel?.postMessage("change");
      await enter();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <main className="login">
      <form onSubmit={login}>
        <Brand />
        <h1>
          A year in <em>photos.</em>
        </h1>
        <p>Sign in to your private album.</p>
        <label>
          Email
          <input
            required
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
          />
        </label>
        <label>
          Password
          <div className="password">
            <input
              required
              name="password"
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Your password"
            />
            <button
              type="button"
              onClick={() => toggle(!visible)}
              aria-label={visible ? "Hide password" : "Show password"}
            >
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="primary wide" disabled={busy}>
          {busy ? "Opening…" : "Sign in"}
          <ArrowRight />
        </button>
        <p className="privacy">
          <LockKeyhole /> Access is limited to two accounts.
        </p>
      </form>
    </main>
  );
}
function Settings({ user, items, close, signout }) {
  const ref = useRef();
  const [help, setHelp] = useState(false),
    [error, fail] = useState("");
  const standalone =
    matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  useEffect(() => {
    ref.current.showModal();
  }, []);
  async function install() {
    if (installation) {
      try {
        await installation.prompt();
        await installation.userChoice;
      } catch {
        setHelp(true);
      }
      installation = null;
    } else setHelp(true);
  }
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="dialogtop">
        <h2>Your album</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <b>{user.email}</b>
      <p>
        {user.role === "owner"
          ? "Owner · Can upload, replace and delete"
          : "Viewer · Read-only access"}
      </p>
      <hr />
      <p>
        Started {label(user.start, 1)}
        <br />
        {user.zone} ·{" "}
        {user.local ? "Saved on this computer" : "Connected database"}
      </p>
      <p>
        {items.length} of 365 photos ·{" "}
        {(items.reduce((s, i) => s + i.bytes, 0) / 1000000).toFixed(1)} MB of
        photos
      </p>
      <p className="small">
        Only the two configured accounts have album access. Manage credentials
        using the private setup tool.
      </p>
      {!standalone && (
        <button className="alt wide" onClick={install}>
          <Download /> Install app
        </button>
      )}
      {help && (
        <p>
          Open the HTTPS link in Safari on iPhone and tap Share → Add to Home
          Screen. On Android, open Chrome’s menu and choose Install app or Add
          to Home screen.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        className="wide"
        onClick={async () => {
          try {
            await signout();
          } catch {
            fail("Reconnect and try signing out again.");
          }
        }}
      >
        <LogOut />
        Sign out
      </button>
    </dialog>
  );
}
function Gallery({ items, start, open, compare, owner, upload }) {
  const [chosen, pick] = useState([]),
    [selecting, setSelecting] = useState(false);
  const groups = new Map();
  for (const p of items) {
    const key = stamp(start, p.day).slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  if (!items.length)
    return (
      <section className="blank">
        <Images />
        <h2>Your album starts here.</h2>
        <p>
          {owner
            ? "Add one photo or import several days at once."
            : "The first photo will appear here when the owner uploads it."}
        </p>
        {owner && (
          <button className="primary" onClick={upload}>
            <ImagePlus />
            Choose photos
          </button>
        )}
      </section>
    );
  return (
    <>
      <div className="gallerytools">
        <p>
          {selecting
            ? "Select two photos · " + chosen.length + "/2"
            : items.length + " of 365 days"}
        </p>
        <div>
          {owner && !selecting && (
            <button className="alt" onClick={upload}>
              <Plus />
              Import
            </button>
          )}
          {items.length > 1 && (
            <button
              className="alt"
              onClick={() => {
                pick([]);
                setSelecting(!selecting);
              }}
            >
              {selecting ? "Cancel" : "Select two"}
            </button>
          )}
          {selecting && (
            <button
              className="primary"
              disabled={chosen.length !== 2}
              onClick={() => compare(chosen.sort((a, b) => a - b))}
            >
              Compare
            </button>
          )}
        </div>
      </div>
      {[...groups.entries()].reverse().map(([key, group]) => (
        <section className="month" key={key}>
          <h2>
            {label(start, group[0].day, { month: "long", year: "numeric" })}
          </h2>
          <div className="grid">
            {group.map((i) => {
              const selected = chosen.includes(i.day);
              return (
                <div className="tile" key={i.day}>
                  <Photo item={i} thumb />
                  <button
                    className={selected ? "selected" : ""}
                    aria-label={"Open day " + i.day}
                    aria-pressed={selecting ? selected : undefined}
                    onClick={() => {
                      if (!selecting) return open(i.day);
                      if (selected) pick(chosen.filter((d) => d !== i.day));
                      else if (chosen.length < 2) pick([...chosen, i.day]);
                    }}
                  >
                    {selecting && <i>{selected && <Check />}</i>}
                    <span>
                      {label(start, i.day, { day: "numeric", month: "short" })}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
function Album({ initial, signout }) {
  const [items, setItems] = useState(initial.photos),
    [user, update] = useState(initial.user);
  const [page, go] = useState("Day"),
    [day, setDay] = useState(() => openingDay(initial)),
    [modal, show] = useState(""),
    [pair, setPair] = useState([]);
  const [busy, spin] = useState(false),
    [message, notify] = useState(""),
    [error, fail] = useState(""),
    [files, load] = useState([]);
  const { start, available } = user,
    owner = user.role === "owner",
    item = items.find((p) => p.day === day);
  const chooser = useRef(),
    camera = useRef(),
    version = useRef(0);
  const latest = stamp(start, day) === user.today;
  function visit(name) {
    go(name);
    window.scrollTo(0, 0);
    fail("");
  }
  function open(n) {
    setDay(n);
    visit("Day");
  }
  function compare(days) {
    setPair(days);
    visit("Compare");
  }
  async function refresh() {
    const v = ++version.current;
    spin(true);
    fail("");
    try {
      const data = await request("album");
      if (!data.user || data.user.email !== user.email) {
        location.reload();
        return;
      }
      if (v !== version.current) return;
      if (!modal && data.user.available > available)
        setDay((n) => (n === available ? data.user.available : n));
      setItems(data.photos);
      update(data.user);
    } catch (e) {
      fail(e.message);
    } finally {
      spin(false);
    }
  }
  useEffect(() => {
    if (modal) return;
    const update = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", update);
    const t = setInterval(update, 120000);
    return () => {
      document.removeEventListener("visibilitychange", update);
      clearInterval(t);
    };
  }, [modal, user.email, available, items]);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => notify(""), 3000);
      return () => clearTimeout(t);
    }
  }, [message]);
  function add(e) {
    const list = Array.from(e.target.files || []);
    e.target.value = "";
    if (!list.length) return;
    if (list.length > 365) return fail("Choose up to 365 photos at a time.");
    fail("");
    load(list);
    show("import");
  }
  function save(result) {
    version.current++;
    setItems((old) =>
      [...old.filter((i) => i.day !== result.day), result].sort(
        (a, b) => a.day - b.day,
      ),
    );
  }
  async function remove() {
    if (!confirm("Permanently delete the photo for " + label(start, day) + "?"))
      return;
    spin(true);
    try {
      await request("photo/" + day, "DELETE", null, item.revision);
      version.current++;
      setItems((old) => old.filter((p) => p.day !== day));
      notify("Photo removed");
    } catch (e) {
      fail(e.message);
    } finally {
      spin(false);
    }
  }
  const close = () => {
    show("");
    load([]);
  };
  return (
    <>
      <header className="bar">
        <div className="container">
          <button
            aria-label="Stillday home"
            onClick={() => open(items.length ? available : 1)}
          >
            <Brand />
          </button>
          <nav>
            {views.map(([v, I]) => (
              <button
                key={v}
                aria-current={page === v ? "page" : undefined}
                onClick={() => visit(v)}
              >
                <I />
                {v}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button
              onClick={refresh}
              aria-label="Refresh album"
              disabled={busy}
            >
              <RefreshCw className={busy ? "spin" : ""} />
            </button>
            <button onClick={() => show("settings")} aria-label="Settings">
              <Settings2 />
            </button>
          </div>
        </div>
      </header>
      <main className="container body">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {page === "Day" ? (
          <>
            <section className="daily">
              <div className="daytitle">
                <button
                  aria-label="Previous day"
                  disabled={day <= 1}
                  onClick={() => open(day - 1)}
                >
                  <ChevronLeft />
                </button>
                <div>
                  <div className="dayline">
                    {latest ? "Today · " : ""}Day {day} of 365
                  </div>
                  <h1>
                    {label(start, day, { day: "numeric", month: "long" })}{" "}
                    <em>{stamp(start, day).slice(0, 4)}</em>
                  </h1>
                </div>
                <button
                  aria-label="Next day"
                  disabled={day >= available}
                  onClick={() => open(day + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
              <div className={"paper" + (item ? " filled" : "")}>
                {item ? (
                  <div className="mat shot">
                    <Photo item={item} />
                  </div>
                ) : (
                  <div className="waiting">
                    <div className="prints" aria-hidden="true">
                      <div />
                    </div>
                    <h2>
                      {owner
                        ? latest
                          ? "Add today’s photo"
                          : "Add a photo"
                        : "No photo yet"}
                    </h2>
                    <p className="small">
                      {owner
                        ? "Photos are resized to under 1.2 MB."
                        : "Only the owner can add photos."}
                    </p>
                  </div>
                )}
                {owner && (
                  <div className="buttons">
                    <button
                      className="primary"
                      onClick={() => camera.current.click()}
                    >
                      <Camera />
                      Take photo
                    </button>
                    <button
                      className="alt"
                      onClick={() => chooser.current.click()}
                    >
                      <ImagePlus />
                      {item ? "Replace" : "Upload"}
                    </button>
                  </div>
                )}
                {item && (
                  <div className="itemlinks">
                    <a
                      href={src(item)}
                      download={"Stillday-" + stamp(start, day) + ".jpg"}
                    >
                      <Download />
                      Save copy
                    </a>
                    {owner && (
                      <button
                        className="danger"
                        disabled={busy}
                        onClick={remove}
                      >
                        <Trash2 />
                        Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="daylinks">
                <button onClick={() => show("dates")}>
                  <CalendarDays />
                  {owner ? "Missed a day?" : "Pick a date"}
                </button>
                {!latest && user.today === stamp(start, available) ? (
                  <button onClick={() => open(available)}>
                    Today <ArrowRight />
                  </button>
                ) : (
                  <button onClick={() => visit("Album")}>
                    {items.length} / 365 photos <ArrowRight />
                  </button>
                )}
              </div>
              {item && items.length > 1 && (
                <button
                  className="link"
                  onClick={() =>
                    compare(
                      day === items[0].day
                        ? [day, items.at(-1).day]
                        : [items[0].day, day],
                    )
                  }
                >
                  Compare with {day === items[0].day ? "latest" : "first"}
                  <ArrowRight />
                </button>
              )}
            </section>
          </>
        ) : (
          <>
            <h1>{page === "Compare" ? "Compare" : "Your album"}</h1>
            {page === "Album" ? (
              <Gallery
                {...{ start, items, owner, open, compare }}
                upload={() => chooser.current.click()}
              />
            ) : (
              <Compare
                {...{ items, start, pair, setPair }}
                onBrowse={() => visit("Album")}
              />
            )}
          </>
        )}
      </main>
      {owner && (
        <>
          <input
            hidden
            type="file"
            accept="image/*"
            capture="user"
            aria-label="Camera"
            ref={camera}
            onChange={add}
          />
          <input
            hidden
            type="file"
            accept="image/*"
            multiple
            aria-label="Upload"
            ref={chooser}
            onChange={add}
          />
        </>
      )}
      {modal === "dates" && (
        <Dates
          {...{ user, items, day, open, close }}
          upload={() => chooser.current.click()}
        />
      )}
      {modal === "import" && (
        <Import
          {...{ items, files, start, available, save, close }}
          initial={files.length > 1 && page === "Album" ? 1 : day}
          finish={(n) => {
            close();
            open(n);
            notify("Photo saved");
          }}
        />
      )}
      {modal === "settings" && (
        <Settings {...{ user, items, signout, close }} />
      )}
      {message && (
        <div className="toast" role="status">
          <Check />
          {message}
        </div>
      )}
    </>
  );
}
function App() {
  const [state, set] = useState(),
    [error, fail] = useState("");
  async function enter() {
    fail("");
    try {
      set(await request("album"));
    } catch (e) {
      fail(e.message);
    }
  }
  useEffect(() => {
    void enter();
    const expire = () => set({ user: null }),
      reload = () => location.reload(),
      back = (e) => {
        if (e.persisted) reload();
      };
    window.addEventListener("still-expired", expire);
    channel?.addEventListener("message", reload);
    window.addEventListener("pageshow", back);
    return () => {
      window.removeEventListener("still-expired", expire);
      channel?.removeEventListener("message", reload);
      window.removeEventListener("pageshow", back);
    };
  }, []);
  if (error || !state)
    return (
      <main className="loading">
        <Brand />
        <p>{error || "Opening your album…"}</p>
        {error && (
          <button className="alt" onClick={enter}>
            Retry
          </button>
        )}
      </main>
    );
  return state.user ? (
    <Album
      initial={state}
      signout={async () => {
        await request("logout", "POST");
        set({ user: null });
        channel?.postMessage("logout");
      }}
    />
  ) : (
    <Login enter={enter} />
  );
}
createRoot(document.getElementById("root")).render(<App />);
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
