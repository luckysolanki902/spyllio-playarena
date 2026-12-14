"use client";
import Icon from "@/components/Icon";
import { useEffect, useRef, useState } from "react";
import { validateUsername } from "@playarena/shared";
import { useSessionStore } from "@/lib/store";
import { disconnectSocket } from "@/lib/socket";
import Link from "next/link";

export const games = {
  wordle: {
    name: "Wordle",
    players: "1–6 players",
    description: "Guess the five-letter word in six tries.",
    rules:
      "Green means right spot. Yellow means right letter, wrong spot. Gray means absent.",
  },
  scribble: {
    name: "Scribble",
    players: "2–8 players",
    description: "Draw a word for friends to guess.",
    rules:
      "Pick a word and draw without letters. When it’s your turn to guess, type in chat. Faster guesses earn more points.",
  },
};
export type Game = keyof typeof games;
export function Brand() {
  return (
    <Link href="/" className="brand">
      Ghostplay
    </Link>
  );
}
export function NameDialog({
  game,
  close,
  done,
}: {
  game?: Game;
  close: () => void;
  done: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { session, createSession } = useSessionStore();
  const [name, setName] = useState(session?.username || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  async function save() {
    if (busy) return;
    const result = validateUsername(name);
    if (!result.ok) return setError(result.error);
    if (session?.username === name.trim()) return done();
    setBusy(true);
    setError("");
    const timer = setTimeout(() => setSlow(true), 3500);
    try {
      disconnectSocket();
      await createSession(name.trim());
      done();
    } catch (e) {
      setError(
        e instanceof Error && e.message.includes("already")
          ? e.message
          : "Couldn’t reach the game server. Try again.",
      );
      setBusy(false);
      setSlow(false);
    } finally {
      clearTimeout(timer);
    }
  }
  return (
    <dialog
      className={"panel nickname " + game}
      ref={ref}
      aria-labelledby="nameTitle"
      onCancel={(e) => (busy ? e.preventDefault() : close())}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <button
          className="exit"
          type="button"
          aria-label="Cancel"
          disabled={busy}
          onClick={close}
        >
          <Icon name="close" size={18}/>
        </button>
        <h2 id="nameTitle">
          {game ? "Play " + games[game].name : "Change name"}
        </h2>
        <label>
          Nickname
          <input
            autoFocus
            autoComplete="nickname"
            placeholder="Your name"
            value={name}
            maxLength={16}
            disabled={busy}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
          />
        </label>
        <p aria-live="polite">
          {error ||
            (slow
              ? "Waking up the game server. This can take a minute."
              : "3–16 letters, numbers or underscores")}
        </p>
        <button className="action" disabled={busy}>
          {busy ? "Connecting…" : game ? "Continue →" : "Save name"}
        </button>
      </form>
    </dialog>
  );
}
