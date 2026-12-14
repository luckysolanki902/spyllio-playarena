"use client";
import Settings from "@/components/Settings";
import GamePreview from "@/components/GamePreview";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Brand, games, NameDialog, type Game } from "@/components/Arcade";
import { useSessionStore } from "@/lib/store";
import { sfx } from "@/lib/sounds";

export default function Home() {
  const router = useRouter();
  const session = useSessionStore((s) => s.session);
  const [ready, setReady] = useState(false);
  const [dialog, setDialog] = useState<Game | "edit" | null>(null);
  const [opening, setOpening] = useState<Game | null>(null);
  useEffect(() => setReady(true), []);
  function open(id: Game) {
    setDialog(null);
    setOpening(id);
    router.push("/games/" + id);
  }
  return (
    <main className="arcade">
      <nav>
        <Brand /><div className="navTools"><Settings/>
        {ready && session && (
          <button onClick={() => setDialog("edit")}>
            {session.username} · Edit
          </button>
        )}
      </div></nav>
      <section className="picker">
        <h1>
          Pick a <em>game</em><span>.</span>
        </h1>
        <p>Play solo or bring your friends.</p>
        <div className="covers">
          {(Object.keys(games) as Game[]).map((id) => {
            const game = games[id];
            return (
              <button
                key={id}
                aria-label={
                  opening === id
                    ? "Opening…"
                    : "Play " +
                      game.name +
                      ", " +
                      game.players +
                      ". " +
                      game.description
                }
                className={"panel cover " + id}
                disabled={!!opening}
                onClick={() => {
                  sfx.click();
                  session ? open(id) : setDialog(id);
                }}
              >
                <GamePreview game={id} />
                <span className="cardCaption">
                  <span>
                    <span className="captionTitle">
                      <strong>{game.name}</strong>
                      <span>{game.players}</span>
                    </span>
                    <small>{opening === id ? "Opening…" : game.description}</small>
                  </span>
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 12h16m-7-7 7 7-7 7" />
                  </svg>
                </span>
              </button>
            );
          })}
        </div>
      </section>
      <footer>
        Made by <a href="https://luckysolanki.com">Lucky Solanki</a>
      </footer>
      {dialog && (
        <NameDialog
          game={dialog === "edit" ? undefined : dialog}
          close={() => setDialog(null)}
          done={() => (dialog === "edit" ? setDialog(null) : open(dialog))}
        />
      )}
    </main>
  );
}
