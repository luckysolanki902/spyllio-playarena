import type { Game } from "./Arcade";

export default function GamePreview({
  game,
  room = false,
}: {
  game: Game;
  room?: boolean;
}) {
  return (
    <span aria-hidden="true" className={room ? "preview roomArt" : "preview"}>
      {game === "wordle" ? (
        <span className="miniGrid">
          {[..."PLANTPEDAL"].map((letter, i) => (
            <span
              key={i}
              className={i === 0 || i >= 5 ? "hit" : i < 3 ? "near" : ""}
            >
              {letter}
            </span>
          ))}
        </span>
      ) : (
        <svg
          viewBox="0 0 220 120"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="3.5"
        >
          <g transform="rotate(-5 110 52)">
            <path d="M68 40 Q66 20 70 8 Q81 12 94 26 Q110 22 126 26 Q138 14 150 10 Q154 24 151 42 C165 68 140 82 110 82 C78 83 53 68 68 40Z" />
            <path d="M84 50 Q89 41 94 50 M125 49 Q131 40 136 49 M101 61 Q104 68 110 60 Q116 68 120 60" />
            <path
              d="M107 56 L113 56 L110 59Z"
              fill="currentColor"
              strokeWidth="2"
            />
            <path
              d="M76 56 L49 50 M75 62 L46 65 M78 68 L57 77 M143 56 L169 51 M144 62 L174 64 M141 68 L164 77"
              strokeWidth="2.6"
            />
          </g>
          <path
            d="M75 112h16m38 0h16 M103 112l7-17 7 17m-11-6h8"
            stroke="#ffbd56"
            strokeWidth="3"
          />
        </svg>
      )}
    </span>
  );
}
