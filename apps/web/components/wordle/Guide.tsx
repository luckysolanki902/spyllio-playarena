"use client";
import { useRef } from "react";

export default function Guide() {
  const modal = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="guideBtn"
        onClick={() => modal.current?.showModal()}
      >
        How to play
      </button>
      <dialog
        className="panel nickname guide"
        aria-labelledby="guideTitle"
        ref={modal}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <h2 id="guideTitle">How to play</h2>
        <p>
          Guess the hidden word in six tries. Type a five-letter word and press
          Enter. Multiplayer rounds last five minutes.
        </p>
        <div className="sample">
          {[..."PLANT"].map((l, i) => (
            <b key={l} className={["exact", "move", "move", "", ""][i]}>
              {l}
            </b>
          ))}
        </div>
        <p>
          <b className="exact">P</b> Right letter, right spot.
        </p>
        <p>
          <b className="move">L</b> Move L and A to new spots.
        </p>
        <p>
          <b>N</b> Leave out N and T.
        </p>
        <p>One possible next guess</p>
        <div className="sample">
          {[..."PEDAL"].map((l, i) => (
            <b key={l} className="exact">
              {l}
            </b>
          ))}
        </div>
        <p>All green? You’ve solved it!</p>
        <button className="action" onClick={() => modal.current?.close()}>
          Got it
        </button>
      </dialog>
    </>
  );
}
