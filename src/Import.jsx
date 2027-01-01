import React, { useRef, useEffect, useState } from "react";
import { X, ImagePlus, Check } from "lucide-react";
import { request, stamp, label, dayNum, prepare, fmt } from "./photos";
export default function Import({
  files,
  start,
  initial,
  available,
  items,
  close,
  save,
  finish,
}) {
  const original = useRef(items).current;
  const single = files.length === 1,
    dlg = useRef(),
    cancel = useRef(false);
  const [day, choose] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [done, count] = useState(0);
  const [ready, setReady] = useState(null),
    [preview, show] = useState(""),
    [auto, byName] = useState(false);
  const [report, results] = useState(null);
  useEffect(() => {
    dlg.current.showModal();
    const modal = dlg.current;
    return () => {
      cancel.current = true;
      modal.close();
    };
  }, []);
  useEffect(() => {
    if (!single) return;
    let stale = false,
      url;
    prepare(files[0])
      .then((blob) => {
        if (!stale) {
          url = URL.createObjectURL(blob);
          show(url);
          setReady(blob);
        }
      })
      .catch((e) => fail(e.message));
    return () => {
      stale = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);
  const seen = new Set();
  const list = files.map((file, i) => {
    const name = file.name.match(/(\d{4})[-_]?(\d{2})[-_]?(\d{2})/);
    const date = name?.slice(1).join("-");
    const n = auto ? (date ? dayNum(start, date) : NaN) : day ? day + i : NaN;
    const valid =
      Number.isInteger(n) &&
      n > 0 &&
      n <= available &&
      (!auto || stamp(start, n) === date);
    const existing = original.find((item) => item.day === n);
    const skip = !valid
      ? "Outside available dates"
      : seen.has(n)
        ? "Duplicate date"
        : existing && !single
          ? "Already saved"
          : "";
    seen.add(n);
    return { file, n, existing, skip, valid };
  });
  const valid = list.filter((r) => !r.skip),
    previous = single && valid[0]?.existing;
  async function upload() {
    if (!valid.length || busy) return;
    if (
      previous &&
      !confirm(
        "Replace the photo on " +
          label(start, day) +
          "? The old photo will be removed.",
      )
    )
      return;
    setBusy(true);
    fail("");
    count(0);
    const saved = [],
      failed = [];
    for (const row of valid) {
      if (cancel.current) break;
      try {
        const data = single ? ready : await prepare(row.file);
        const result = await request(
          "photo/" + row.n,
          "PUT",
          data,
          previous?.revision,
        );
        saved.push(result);
        save(result);
      } catch (e) {
        failed.push({ name: row.file.name, why: e.message });
        if (single) {
          fail(e.message);
          setBusy(false);
          return;
        }
      }
      count(saved.length + failed.length);
    }
    setBusy(false);
    if (single) return finish(day);
    results({
      saved: saved.length,
      failed,
      skipped: files.length - saved.length - failed.length,
    });
  }
  return (
    <dialog
      ref={dlg}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="dialogtop">
        <h2>
          {report
            ? "Import complete"
            : single
              ? "Review photo"
              : "Import photos"}
        </h2>
        <button aria-label="Close" disabled={busy} onClick={close}>
          <X />
        </button>
      </div>
      {report ? (
        <>
          <p>
            {report.saved} saved · {report.skipped} skipped ·{" "}
            {report.failed.length} failed
          </p>
          {report.failed.map((e, i) => (
            <p key={i} className="error">
              {e.name} · {e.why}
            </p>
          ))}
          <button className="primary wide" onClick={close}>
            Done
          </button>
        </>
      ) : (
        <>
          {single ? (
            <div className="mat review">
              {preview ? (
                <img src={preview} alt="Prepared upload" />
              ) : (
                <span>{error ? "Photo unavailable" : "Preparing…"}</span>
              )}
            </div>
          ) : (
            <>
              <p>
                Files in selection order fill consecutive days. Existing photos
                are always skipped.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={auto}
                  disabled={busy}
                  onChange={(e) => byName(e.target.checked)}
                />
                Read YYYY-MM-DD or YYYYMMDD from filenames
              </label>
            </>
          )}
          {!auto && (
            <label>
              {single ? "Photo date" : "First photo date"}
              <input
                type="date"
                min={start}
                max={stamp(start, available)}
                value={day ? stamp(start, day) : ""}
                disabled={busy}
                onChange={(e) =>
                  choose(e.target.value ? dayNum(start, e.target.value) : null)
                }
              />
            </label>
          )}
          {single && ready && (
            <p className="small">
              {(ready.size / 1000000).toFixed(2)} MB prepared · Camera metadata
              removed
            </p>
          )}
          {!single && (
            <div className="importlist">
              {list.map(({ file, n, valid, skip }, i) => (
                <div key={i}>
                  <span>{file.name}</span>
                  <b>
                    {valid ? "Day " + fmt(n) : ""} {skip}
                  </b>
                </div>
              ))}
            </div>
          )}
          {busy && (
            <>
              <progress value={done} max={valid.length} />
              <p>
                Saving {Math.min(done + 1, valid.length)} of {valid.length}…
                Keep this window open.
              </p>
            </>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {single && !valid.length && (
            <p role="alert">
              Choose a date between Day 1 and today in this album.
            </p>
          )}
          <button
            className="primary wide"
            disabled={
              busy || (!day && !auto) || !valid.length || (single && !ready)
            }
            onClick={upload}
          >
            {single ? <Check /> : <ImagePlus />}
            {busy
              ? "Saving…"
              : single
                ? previous
                  ? "Replace photo"
                  : "Save photo"
                : "Save " + valid.length + " of " + files.length + " photos"}
          </button>
          {busy && !single && (
            <button
              className="wide"
              onClick={() => {
                cancel.current = true;
              }}
            >
              Stop after this photo
            </button>
          )}
        </>
      )}
    </dialog>
  );
}
