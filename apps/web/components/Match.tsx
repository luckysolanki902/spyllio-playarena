"use client";
import Icon from "@/components/Icon";
import { useEffect, useState } from "react";
import { rankByTotal, type Recap } from "@playarena/shared";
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
}: Props & {
  start: () => void;
  code: string | null;
  seconds: number | null;
  privateRoom: boolean;
  host: boolean;
  error: string;
}) {
  const [copied, copy] = useState("");
  const count = players.length;
  const duo = game === "scribble" && count === 2;
  return (
    <div className="slipArea">
      <section className="slip">
        <div className="line">
          <small>
            {privateRoom ? "Private room" : "Quick match"} {code && "· " + code}
          </small>
          <button
            className="copyBtn"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.href);
                copy("Copied");
                setTimeout(() => copy(""), 2200);
              } catch {
                copy("Copy URL from browser");
              }
            }}
          >
            {copied || "Copy link"}
          </button>
        </div>
        <h2>
          {error ||
            (!count
              ? "Connecting…"
              : count === 1
                ? "Invite a friend"
                : duo
                  ? "Team challenge"
                  : count + " players ready")}
        </h2>
        <div className="roster">
          {players.map((p) => (
            <span key={p.sessionId}>
              {p.username}
              {p.sessionId === id ? " · You" : ""}
              {privateRoom && p.isHost ? " · Host" : ""}
              {votes.includes(p.sessionId) ? (
                <Icon name="check" size={15} />
              ) : null}
            </span>
          ))}
        </div>
        <p>
          {game === "wordle"
            ? "3 words · 2 minutes each. Solves start at 1,000. Each extra guess costs 150. Speed adds up to 100. Unsolved? Keep 20 per green position."
            : duo
              ? "Take turns drawing four sketches. Each solve adds 100 plus up to 100 for speed to one team score. Aim for 600 together."
              : count < 2
                ? "Two play as a team. With three or more, compete for the highest score."
                : "80 seconds per sketch. Guess for 100 plus up to 100 for speed. The artist gets 100 if more than half the guessers solve it."}
        </p>
        {error ? (
          <Link href={"/games/" + game}>Find another room →</Link>
        ) : privateRoom ? (
          host ? (
            <button className="inkBtn" disabled={count < 2} onClick={start}>
              {count < 2
                ? "Waiting for a friend"
                : "Start Game · " + count + " players"}
            </button>
          ) : (
            <strong>Waiting for the host to start…</strong>
          )
        ) : seconds !== null ? (
          <strong>More can join · Starting in {seconds}s</strong>
        ) : (
          <>
            <strong>Waiting for a group · 30s timer at 3 players</strong>
            {count === 2 && (
              <button className="inkBtn" onClick={vote}>
                {votes.includes(id) ? "Ready · Cancel" : "Play with two"} ·{" "}
                {votes.length}/2
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export function MatchResults({
  game,
  players,
  id,
  votes,
  vote,
  recap,
  round,
  total,
}: Props & { recap: Recap; round: number; total: number }) {
  const { team, standings = [], word, nextRoundIn, interrupted } = recap;
  const sorted = rankByTotal(standings);
  const me = sorted.find((p) => p.sessionId === id);
  const final = !nextRoundIn;
  const won = team ? team.total >= 600 : me?.rank === 1 && !me.tied;
  const gap = (sorted[0]?.totalScore || 0) - (me?.totalScore || 0);
  const score = team?.total ?? me?.totalScore ?? 0;
  const [left, setLeft] = useState(nextRoundIn);
  const [best, setBest] = useState(0);
  useEffect(() => {
    if (interrupted) return;
    if (final) {
      const key =
        "ghost.best." + game + "." + (team ? "team" : standings.length);
      try {
        const high = Math.max(score, Number(localStorage.getItem(key)) || 0);
        localStorage.setItem(key, String(high));
        setBest(high);
      } catch {}
      const chime = setTimeout(() => (won ? sfx.win() : sfx.flip()), 450);
      return () => clearTimeout(chime);
    }
    const end = Date.now() + 1000 * nextRoundIn;
    const t = setInterval(
      () => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000))),
      250,
    );
    return () => clearInterval(t);
  }, [recap]);
  const title = interrupted
    ? "Match stopped"
    : !final
      ? word
        ? word.toUpperCase()
        : "Turn skipped"
      : team
        ? won
          ? "Target reached!"
          : "Team score"
        : !sorted[0]?.totalScore
          ? "No points this match"
          : won
            ? "You won!"
            : me?.rank === 1
              ? "Shared win!"
              : sorted[0].tied
                ? "Tie for first"
                : sorted[0].username + " wins!";
  return (
    <div className="slipArea">
      <section
        className={
          "slip results " + (won && final && !interrupted ? "champ" : "")
        }
      >
        <small>
          {final ? "Match recap" : "Round " + round + " / " + total}
          {word && (final ? " · " + word.toUpperCase() : " · Answer")}
        </small>
        {won && final && !interrupted && (
          <div className="award">
            <Icon name="trophy" size={44} />
          </div>
        )}
        <h2>{title}</h2>
        {interrupted ? (
          <p>A player left. No winner declared.</p>
        ) : team ? (
          <div className="teamMeter">
            <strong>
              {team.total} <small>/ 600 pts</small>
            </strong>
            <progress value={team.total} max="600" />
            <b>
              +{team.gained} this sketch · {team.solved}/{round} solved
            </b>
            <p>
              {team.streak > 1 ? team.streak + " in a row · " : ""}
              {team.total >= 600
                ? "Stretch goal · 800"
                : 600 - team.total + " to target"}
            </p>
          </div>
        ) : (
          <>
            <div className="scoreLine">
              <small>Standings</small>
              <small>Round</small>
              <small>Total</small>
            </div>
            {sorted.map((p) => (
              <div
                key={p.sessionId}
                className={"scoreLine " + (p.sessionId === id ? "mine" : "")}
              >
                <div>
                  <b>
                    {p.tied ? "=" : ""}
                    {p.rank}　{p.username}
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
            {gap > 0 && <strong>{gap} points behind the lead</strong>}
          </>
        )}
        {!final ? (
          <>
            <strong>
              {recap.nextDrawer
                ? recap.nextDrawer + " draws next"
                : "Next round"}{" "}
              · {left}s
            </strong>
            <progress value={left} max={nextRoundIn} />
          </>
        ) : (
          <>
            {!interrupted && <small>Best on this device · {best} pts</small>}
            {players.length >= 2 && (
              <button className="inkBtn" onClick={vote}>
                {votes.includes(id) ? "Ready · Cancel" : "Rematch"} ·{" "}
                {votes.length}/{players.length}
              </button>
            )}
            <Link href={"/games/" + game}>New room →</Link>
          </>
        )}
      </section>
    </div>
  );
}
