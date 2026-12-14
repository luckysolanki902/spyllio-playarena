"use client";
import { SKETCH_SECONDS } from "@playarena/shared";
import Settings from "@/components/Settings";
import GamePreview from "@/components/GamePreview";
import { useState } from "react";
import Guide from "./wordle/Guide";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { games, Brand, type Game } from "./Arcade";
import { useSessionStore } from "@/lib/store";
import { sfx } from "@/lib/sounds";
const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
type Mode = "public" | "private" | "join";
type Room = {
  id: string;
  game: Game;
  status: string;
  players: number;
  maxPlayers: number;
};
export default function Lobby({ game }: { game: Game }) {
  const { token, session, clearSession } = useSessionStore();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<Mode | null>(null);
  const [error, setError] = useState("");
  const info = games[game];
  async function play(mode: Mode) {
    if (busy || !token) return;
    setBusy(mode);
    setError("");
    if (mode === "public") {
      sfx.click();
      router.push("/games/" + game + "/quick");
      return;
    }
    const signal = AbortSignal.timeout(75000);
    async function request(path: string, body?: object) {
      const res = await fetch(API + path, {
        signal,
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
      });
      if (res.status === 401) clearSession();
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.message || "Couldn’t open the room. Try again.");
      return data;
    }
    try {
      let room: Room | undefined;
      if (mode === "join")
        room = (await request("/rooms/join", { code: code.trim() })).room;
      if (!room)
        room = (await request("/rooms", {
          game,
          visibility: mode,
          maxPlayers: game === "wordle" ? 6 : 8,
        })) as Room;
      sfx.go();
      router.push("/games/" + room.game + "/" + room.id);
    } catch (e) {
      setBusy(null);
      setError(
        e instanceof Error && e.constructor === Error
          ? e.message
          : "Connection lost. Please try again.",
      );
    }
  }
  return (
    <main className={"arcade " + game}>
      <nav>
        <Brand /><div className="navTools"><Settings/>
        <Link href="/">← All games</Link>
      </div></nav>
      <section className="lobby panel">
        <div>
          <GamePreview game={game} />
          <div className="details">
            <div className="line">
              <h1>{info.name}</h1>
              <small>{info.players}</small>
            </div>
            <p>{game === "wordle" ? info.description : info.rules}</p>
            {game === "wordle" && <Guide />}
            <p className="matchNote">{game === "wordle" ? "3 rounds · 5 minutes each · 6 guesses" : `1v1 or free-for-all · ${SKETCH_SECONDS} seconds per sketch`}</p>
          </div>
        </div>
        <div className="modes">
          <h2>Play as {session?.username}</h2>
          {game === "wordle" && (
            <Link href="/games/wordle/solo">
              Solo practice <span>→</span>
            </Link>
          )}
          <button
            disabled={!!busy}
            className="action"
            onClick={() => play("public")}
          >
            {busy === "public" ? "Finding opponents…" : "Quick match"}{" "}
            <span>→</span>
          </button>
          <p className="matchNote">1v1 or group match</p>
          <button disabled={!!busy} onClick={() => play("private")}>
            {busy === "private" ? "Creating…" : "Create private room"}{" "}
            <span>+</span>
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void play("join");
            }}
          >
            <input
              aria-label="Room code"
              maxLength={6}
              placeholder="Room code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().trim())}
            />
            <button disabled={!!busy || !code}>
              {busy === "join" ? "Joining…" : "Join"}
            </button>
          </form>
          {error && <p role="alert">{error}</p>}
        </div>
      </section>
    </main>
  );
}
