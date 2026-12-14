"use client";
import Icon from "@/components/Icon";
import { useEffect, useState } from "react";
import { rankByTotal, SKETCH_SECONDS, type Recap } from "@playarena/shared";
import Link from "next/link";
import { sfx } from "@/lib/sounds";

type Props = {
  game: "wordle" | "scribble";
  players: { sessionId: string; username: string; isHost: boolean }[];
  id: string;
  votes: string[];
  vote: () => void;
};
export function MatchLobby({
  game,
  players,
  id,
  votes,
  vote,
  start,
  code,
  seconds,
  privateRoom,
  host,
  error,
  connection,
}: Props & {
  start: () => void;
  code: string | null;
  seconds: number | null;
  privateRoom: boolean;
  host: boolean;
  error: string;
  connection: string;
}) {
  const [copied, copy] = useState("");
  const count = players.length;
  const duel = count === 2 && !privateRoom;
  const title =
    error ||
    connection ||
    (!count
      ? privateRoom
        ? "Joining game…"
        : "Finding opponents…"
      : count === 1
        ? privateRoom
          ? "Invite friends"
          : "Finding opponents"
        : count === 2
          ? "Head to head"
          : count + " players");
  return (
    <div className="slipArea">
      <section className="slip arena">
        {privateRoom && code && !connection && !error ? (
          <div className="line">
            <small>Private · {code}</small>
            <button
              className="copyBtn"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(location.href);
                  copy("Copied");
                  setTimeout(() => copy(""), 2000);
                } catch {
                  copy("Copy URL from browser");
                }
              }}
            >
              {copied || "Copy link"}
            </button>
          </div>
        ) : (
          <small>{privateRoom ? "Private invite" : "Quick match"}</small>
        )}
        <h2 role="status">{title}</h2>
        {error ? (
          privateRoom ? (
            <Link href={"/games/" + game}>Game menu</Link>
          ) : (
            <button
              className="inkBtn"
              onClick={() =>
                window.location.replace("/games/" + game + "/quick")
              }
            >
              Find opponents
            </button>
          )
        ) : connection || !count ? (
          <div className="searchPulse" aria-label="Connecting">
            <i />
            <i />
            <i />
          </div>
        ) : (
          <>
            <div className="specs">
              {game === "wordle" ? (
                <>
                  <b>3 rounds</b>
                  <b>5 min each</b>
                  <b>6 tries</b>
                </>
              ) : (
                <>
                  <b>{count <= 2 ? 4 : count === 3 ? 6 : count} sketches</b>
                  <b>{SKETCH_SECONDS}s each</b>
                </>
              )}
            </div>
            <div className={"faces " + (count > 2 ? "crowd" : "")}>
              {players.map((p, i) => (
                <div className="seat" key={p.sessionId}>
                  <Ghost index={i} ready={votes.includes(p.sessionId)} />
                  <strong>{p.username}</strong>
                  <small>
                    {p.sessionId === id
                      ? "You"
                      : p.isHost && privateRoom
                        ? "Host"
                        : ""}
                    {votes.includes(p.sessionId)
                      ? p.sessionId === id
                        ? " · Ready"
                        : "Ready"
                      : ""}
                  </small>
                </div>
              ))}
              {count <= 2 && <b className="versus">VS</b>}
              {count === 1 && (
                <div className="seat">
                  <div className="seeking">?</div>
                  <strong>{privateRoom ? "Friend" : "Opponent"}</strong>
                </div>
              )}
            </div>
            {privateRoom ? (
              host ? (
                <button disabled={count < 2} className="inkBtn" onClick={start}>
                  {count < 2 ? "Waiting for a friend" : "Start Game"}
                </button>
              ) : (
                <b>Waiting for the host</b>
              )
            ) : duel ? (
              <Ready {...{ votes, id, vote }} count={2} label="Ready for 1v1" />
            ) : seconds !== null ? (
              <div role="status" className="groupClock">
                Starting in {seconds}s<progress max={30} value={seconds} />
              </div>
            ) : (
              <div className="searchPulse" aria-label="Searching">
                <i />
                <i />
                <i />
              </div>
            )}
            {duel && !votes.includes(id) && (
              <small>Or stay here for a group</small>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function Ready({
  votes,
  id,
  vote,
  count,
  label,
}: {
  votes: string[];
  id: string;
  vote: () => void;
  count: number;
  label: string;
}) {
  const ready = votes.includes(id);
  return (
    <div className="voteArea">
      {ready ? (
        <div className="waiting" role="status">
          <Icon name="check" />{" "}
          {count === 2
            ? "Ready · Waiting for rival"
            : "Ready · " + votes.length + "/" + count}
          <button onClick={vote}>Undo</button>
        </div>
      ) : (
        <button className="inkBtn" onClick={vote}>
          {label}{" "}
          {votes.length > 0 && (
            <span>
              {" "}
              · {votes.length}/{count}
            </span>
          )}
        </button>
      )}
    </div>
  );
}
const palette = [
  "#75dfbc",
  "#ffb382",
  "#b8afff",
  "#fbd46a",
  "#91d8ff",
  "#ffaecb",
  "#c9e985",
  "#eac69d",
];
function Ghost({ index, ready = false }: { index: number; ready?: boolean }) {
  return (
    <div className="ghost">
      <svg
        aria-hidden="true"
        viewBox="0 0 90 90"
        fill="none"
        stroke="#202f29"
        strokeWidth="3.3"
        strokeLinecap="round"
      >
        <ellipse
          cx="45"
          cy="81"
          rx="29"
          ry="4"
          fill="#23382816"
          stroke="none"
        />
        <g className="bob">
          <path
            fill={palette[index % 8]}
            d="M12 71V41a33 33 0 1 1 66 0v30q0 7-6 4l-10-6q-3-2-6 1l-8 6q-3 2-6 0l-8-6q-3-3-6-1l-10 6q-6 3-6-4Z"
          />
          <path
            d="M22 34q2-10 12-15"
            stroke="white"
            opacity=".75"
            strokeWidth="5"
          />
          {ready ? (
            <path d="M26 42q5-9 10 0m18 0q5-9 10 0" />
          ) : (
            <path strokeWidth="6" d="M31 38v6m28-6v6" />
          )}
          <path d={index % 2 ? "M39 49q6 9 12 0" : "M39 50q6 5 12 0"} />
          <path
            stroke="#da6957"
            opacity=".6"
            strokeWidth="5"
            d="M23 50h5m34 0h5"
          />
        </g>
      </svg>
      {ready && (
        <span>
          <Icon name="check" size={17} />
        </span>
      )}
    </div>
  );
}

function Medal({ rank }: { rank: number }) {
  const name = ["", "Gold", "Silver", "Bronze"][rank];
  return name ? (
    <svg className="medal" viewBox="0 0 42 50" role="img" aria-label={name}>
      <path d="M5 2h12l12 20H17z" fill="#2b796a" />
      <path d="M37 2H25L13 22h12z" fill="#50b89c" />
      <circle
        cx="21"
        cy="30"
        r="17"
        strokeWidth="2"
        stroke={["", "#b98214", "#778391", "#a35c38"][rank]}
        fill={["", "#ffda58", "#dae3ec", "#eaa578"][rank]}
      />
      <circle cx="21" cy="30" r="13" stroke="white" opacity=".55" fill="none" />
      <text
        x="21"
        y="36"
        fontWeight="1000"
        fontSize="18"
        textAnchor="middle"
        fill="#302f27"
      >
        {rank}
      </text>
    </svg>
  ) : (
    <b>#{rank}</b>
  );
}

export function MatchResults(
  props: Props & { recap: Recap; round: number; total: number },
) {
  const { recap, round, total, players, id, votes, vote, game } = props;
  const { word, nextDrawer, standings = [], interrupted, nextRoundIn } = recap;
  const [left, setLeft] = useState(nextRoundIn || 3);
  const [best, setBest] = useState(0);
  const sorted = rankByTotal(standings);
  const me = sorted.find((p) => p.sessionId === id);
  const result = me?.rank !== 1 ? "loss" : me.tied ? "tie" : "win";
  const final = !nextRoundIn && !left;
  useEffect(() => {
    if (interrupted) return;
    const seconds = nextRoundIn || 3;
    const deadline = Date.now() + seconds * 1000;
    setLeft(seconds);
    const timer = setInterval(() => {
      const n = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(n);
      if (!n) clearInterval(timer);
    }, 100);
    return () => clearInterval(timer);
  }, [recap, nextRoundIn, interrupted]);
  useEffect(() => {
    if (!final || interrupted || !me) return;
    const key = "ghost.best." + game + "." + standings.length;
    try {
      const high = Math.max(
        me.totalScore,
        Number(localStorage.getItem(key)) || 0,
      );
      localStorage.setItem(key, String(high));
      setBest(high);
    } catch {}
    const cue = setTimeout(() => sfx[result](), 100);
    return () => clearTimeout(cue);
  }, [final, game, interrupted, result, standings.length, me?.totalScore]);
  const title =
    result === "win"
      ? "You won!"
      : result === "tie"
        ? "It’s a draw!"
        : sorted[0]?.tied
          ? "Tie for first"
          : sorted[0]?.username + " wins!";
  return (
    <div className="slipArea">
      {interrupted ? (
        <section className="slip results">
          <h2>Match stopped</h2>
          <p>A player left. No winner declared.</p>
          <Link href={"/games/" + game}>Game menu</Link>
        </section>
      ) : !final ? (
        <section key="reveal" className="slip results reveal">
          <small>
            Round {round} / {total} · Answer
          </small>
          {game === "wordle" ? (
            <h2 className="answerTiles" aria-label={word.toUpperCase()}>
              {[...word.toUpperCase()].map((letter, i) => (
                <span style={{ animationDelay: i * 55 + "ms" }} key={i}>
                  {letter}
                </span>
              ))}
            </h2>
          ) : (
            <h2>{word.toUpperCase() || "Turn skipped"}</h2>
          )}
          <div className="scoreLine">
            <small>Player</small>
            <small>Round</small>
            <small>Total</small>
          </div>
          {sorted.map((p) => (
            <div
              className={"scoreLine " + (p.sessionId === id ? "mine" : "")}
              key={p.sessionId}
            >
              <div>
                <b>
                  {p.username}
                  {p.sessionId === id ? " · You" : ""}
                </b>
                <p>
                  {p.detail}
                  {p.streak > 1 ? " · " + p.streak + " streak" : ""}
                </p>
              </div>
              <em>+{p.roundScore}</em>
              <b>{p.totalScore}</b>
            </div>
          ))}
          <strong>
            {!nextRoundIn
              ? "Final scores"
              : nextDrawer
                ? nextDrawer + " draws next"
                : "Next round"}{" "}
            · {left}s
          </strong>
          <progress value={left} max={nextRoundIn || 3} />
        </section>
      ) : (
        <section key="podium" className={"slip results outcome " + result}>
          <div className="celebrate" aria-hidden="true">
            {Array.from({ length: 18 }, (_, i) => (
              <i
                key={i}
                style={{
                  background: palette[i % 8],
                  left: ((i * 37) % 99) + "%",
                  animationDelay: (i % 7) * 0.08 + "s",
                }}
              />
            ))}
          </div>
          <small>Final standings</small>
          <h2 role="status">{title}</h2>
          <div className="podium">
            {sorted
              .filter((p) => p.rank <= 3)
              .map((p) => (
                <div className={"place rank" + p.rank} key={p.sessionId}>
                  <Ghost
                    index={Math.max(
                      0,
                      players.findIndex(
                        (player) => player.sessionId === p.sessionId,
                      ),
                    )}
                    ready={votes.includes(p.sessionId)}
                  />
                  <strong>{p.username}</strong>
                  <small>{p.sessionId === id ? "You" : " "}</small>
                  <div className="step">
                    <Medal rank={p.rank} />
                    <b>{p.totalScore}</b>
                  </div>
                </div>
              ))}
          </div>
          {sorted
            .filter((p) => p.rank > 3)
            .map((p) => (
              <div
                className={"line runner " + (p.sessionId === id ? "mine" : "")}
                key={p.sessionId}
              >
                <b>
                  #{p.rank}　{p.username}
                  {p.sessionId === id ? " · You" : ""}
                </b>
                <b>{p.totalScore}</b>
              </div>
            ))}
          <small>
            {result === "loss"
              ? sorted[0].totalScore -
                (me?.totalScore ?? 0) +
                " behind first · "
              : ""}
            Personal best {best}
          </small>
          {players.length >= 2 && (
            <Ready
              {...{ id, votes, vote }}
              label="Rematch"
              count={players.length}
            />
          )}
          <Link href={"/games/" + game}>Game menu →</Link>
        </section>
      )}
    </div>
  );
}
