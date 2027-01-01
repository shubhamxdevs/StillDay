import React, { useState, useEffect, useRef } from "react";
import {
  Columns2,
  SplitSquareHorizontal,
  Play,
  Pause,
  Images,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";
import { src, label, fmt } from "./photos";
export function Photo({ item, thumb = false }) {
  const [failed, fail] = useState(false);
  useEffect(() => fail(false), [item?.revision]);
  return failed ? (
    <button
      type="button"
      className="retry"
      onClick={(e) => {
        e.stopPropagation();
        fail(false);
      }}
    >
      Retry photo
    </button>
  ) : (
    <img
      key={item.revision}
      src={src(item, thumb)}
      loading={thumb ? "lazy" : "eager"}
      alt={"Day " + item.day}
      onError={() => fail(true)}
    />
  );
}
export default function Compare({ items, start, pair, setPair, onBrowse }) {
  const [mode, change] = useState("Side by side"),
    [pos, move] = useState(50);
  const [idx, select] = useState(0),
    [play, run] = useState(false),
    [speed, delay] = useState(950);
  const index = Math.min(idx, items.length - 1),
    current = items[index];
  const first =
    items.find((i) => i.day === pair[0] && i.day < items.at(-1).day) ||
    items[0];
  const second =
    items.find((i) => i.day === pair[1] && i.day > first?.day) || items.at(-1);
  useEffect(() => {
    run(false);
  }, [mode, items.length]);
  useEffect(() => {
    if (!play || !current) return;
    let cancelled = false,
      timeout;
    const next = items[index + 1];
    if (!next) {
      run(false);
      return;
    }
    const img = new Image();
    const advance = () => {
      if (!cancelled) timeout = setTimeout(() => select(index + 1), speed);
    };
    img.onload = advance;
    img.onerror = () => {
      if (!cancelled) run(false);
    };
    img.src = src(next, true);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [play, index, speed, items]);
  if (items.length < 2)
    return (
      <section className="blank">
        <Images />
        <h2>Two photos tell a story.</h2>
        <p>Save photos from two different days to start comparing.</p>
        <button className="alt" onClick={onBrowse}>
          Open album <ArrowRight />
        </button>
      </section>
    );
  const choice = (photo, n) => (
    <label>
      {n ? "Later photo" : "Earlier photo"}
      <select
        aria-label={n ? "Later photo" : "Earlier photo"}
        value={photo.day}
        onChange={(e) =>
          setPair(
            n ? [first.day, +e.target.value] : [+e.target.value, second.day],
          )
        }
      >
        {items.map((i) => (
          <option
            key={i.day}
            value={i.day}
            disabled={n ? i.day <= first.day : i.day >= second.day}
          >
            Day {fmt(i.day)} · {label(start, i.day)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="compare">
      <div className="switch">
        {[
          ["Side by side", Columns2],
          ["Slider", SplitSquareHorizontal],
          ["Playback", Play],
        ].map(([title, Icon]) => (
          <button
            key={title}
            aria-pressed={mode === title}
            onClick={() => change(title)}
          >
            <Icon />
            {title}
          </button>
        ))}
      </div>
      {mode !== "Playback" ? (
        <>
          <div className="selectors">
            {choice(first, 0)}
            {choice(second, 1)}
          </div>
          {mode === "Side by side" ? (
            <div className="two">
              {[first, second].map((i) => (
                <div className="mat" key={i.day}>
                  <Photo item={i} />
                </div>
              ))}
            </div>
          ) : (
            <div className="mat reveal">
              <Photo item={second} />
              <div
                className="overlay"
                style={{ clipPath: "inset(0 " + (100 - pos) + "% 0 0)" }}
              >
                <Photo item={first} />
              </div>
              <div className="line" style={{ left: pos + "%" }}>
                <span>‹ ›</span>
              </div>
              <input
                aria-label="Reveal earlier photo"
                type="range"
                min="0"
                max="100"
                value={pos}
                onChange={(e) => move(+e.target.value)}
              />
            </div>
          )}
          <div className="comparefoot">
            <span>
              {second.day - first.day}{" "}
              {second.day - first.day === 1 ? "day" : "days"} apart
            </span>
            <button
              className="link"
              onClick={() => setPair([items[0].day, items.at(-1).day])}
            >
              First to latest <ArrowRight />
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="playbar">
            <b>
              Day {fmt(current.day)} · {label(start, current.day)}
            </b>
            <span>
              {index + 1} / {items.length}
            </span>
          </div>
          <div className="mat playback">
            <Photo item={current} thumb={play} />
          </div>
          <input
            className="seek"
            type="range"
            aria-label="Photo number"
            min="0"
            max={items.length - 1}
            value={index}
            onChange={(e) => {
              run(false);
              select(+e.target.value);
            }}
          />
          <div className="playbuttons">
            <button
              aria-label="Previous photo"
              disabled={!index}
              onClick={() => {
                run(false);
                select(index - 1);
              }}
            >
              <ArrowLeft />
            </button>
            <button
              className="primary"
              onClick={() => {
                if (index === items.length - 1) select(0);
                run(!play);
              }}
            >
              {play ? <Pause /> : <Play />}
              {play ? "Pause" : "Play"}
            </button>
            <button
              aria-label="Next photo"
              disabled={index === items.length - 1}
              onClick={() => {
                run(false);
                select(index + 1);
              }}
            >
              <ArrowRight />
            </button>
            <select
              value={speed}
              aria-label="Playback speed"
              onChange={(e) => delay(+e.target.value)}
            >
              <option value={1900}>0.5×</option>
              <option value={950}>1×</option>
              <option value={475}>2×</option>
              <option value={190}>5×</option>
            </select>
          </div>
          <p className="small">
            Playback uses previews. Pause to see the full photo.
          </p>
        </>
      )}
    </div>
  );
}
