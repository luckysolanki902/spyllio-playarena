import type { Game } from "./Arcade";

export default function GamePreview({
  game,
  room = false,
}: {
  game: Game;
  room?: boolean;
}) {
  return (
    <img
      className={room ? "preview roomArt" : "preview"}
      src={`/${game}.webp`}
      width={1254}
      height={624}
      alt=""
      draggable={false}
    />
  );
}
