import React, { useRef, useEffect, useState } from "react";
import { X, ArrowRight, ImagePlus } from "lucide-react";
import { dayNum, label, stamp, missedDays } from "./photos";

export default function Dates({ user, items, day, close, open, upload }) {
  const ref = useRef();
  const { start, available } = user;
  const [date, choose] = useState(stamp(start, day));
  const selected = dayNum(start, date);
  const missed = missedDays(user, items);
  const jump = (n) => {
    close();
    open(n);
  };
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-labelledby="choose-day">
      <div className="dialogtop">
        <h2 id="choose-day">Choose a day</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (selected >= 1 && selected <= available) jump(selected);
        }}
      >
        <label>
          Photo date
          <input
            required
            type="date"
            value={date}
            onChange={(e) => choose(e.target.value)}
            min={start}
            max={stamp(start, available)}
          />
        </label>
        <button
          className="primary wide"
          disabled={!(selected >= 1 && selected <= available)}
        >
          Open day <ArrowRight />
        </button>
      </form>
      {user.role === "owner" && (
        <>
          <hr />
          <b>Missed days</b>
          {!missed.length ? (
            <p>
              {available === 1
                ? "Your album starts on " +
                  label(start, 1) +
                  ". Any days you miss will appear here."
                : "All earlier days have a photo."}
            </p>
          ) : (
            <>
              <p className="small">Choose a date to upload its photo.</p>
              <div className="missed">
                {missed.map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      jump(n);
                      upload();
                    }}
                  >
                    <span>
                      {stamp(start, n + 1) === user.today ? "Yesterday · " : ""}
                      {label(start, n)}
                    </span>
                    <ImagePlus />
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </dialog>
  );
}
