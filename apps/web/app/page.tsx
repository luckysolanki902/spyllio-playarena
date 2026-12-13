"use client";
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
        <Brand />
        {ready && session && (
          <button onClick={() => setDialog("edit")}>
            {session.username} · Edit
          </button>
        )}
      </nav>
      <section className="picker">
        <h1>
          Pick a game<span>.</span>
        </h1>
        <p>Play solo or bring your friends.</p>
        <div className="covers">
          {(Object.keys(games) as Game[]).map((id) => {
            const game = games[id];
            return (
              <button
                key={id}
                className={"panel cover " + id}
                disabled={!!opening}
                onClick={() => {
                  sfx.click();
                  session ? open(id) : setDialog(id);
                }}
              >
                <span className="poster" />
                <span className="details">
                  <span className="line">
                    <strong>{game.name}</strong>
                    <small>{game.players}</small>
                  </span>
                  <span>{game.description}</span>
                  <span className="action">
                    {opening === id ? "Opening…" : "Play " + game.name}
                    <span aria-hidden>→</span>
                  </span>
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
