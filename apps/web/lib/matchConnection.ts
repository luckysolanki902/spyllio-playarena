import type { Socket } from "socket.io-client";
import type { Room } from "@playarena/shared";

type Options = {
  game: "wordle" | "scribble";
  route: string;
  joined: (room: Room) => void;
  status: (text: string) => void;
  failed: (message: string) => void;
};

// The /quick URL represents intent, never a particular server-side seat.
// Only search again while waiting. A lost active game must not start a new one.
export function bindMatch(
  socket: Socket,
  { game, route, joined, status, failed }: Options,
) {
  const quick = route === "quick";
  let assigned = quick ? undefined : route;
  let searching = quick;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let pending = true;
  let attempts = 0;

  function join() {
    clearTimeout(retry);
    if (!socket.connected) return;
    pending = true;
    socket.emit("lobby:join-room", {
      roomId: assigned,
      quick: searching ? game : undefined,
    });
    retry = setTimeout(() => {
      if (pending) {
        status("Reconnecting…");
        join();
      }
    }, 10000);
  }

  socket.on("connect", join);
  socket.on("connect_error", () => status("Connecting to game server…"));
  socket.on("disconnect", () => {
    clearTimeout(retry);
    status("Reconnecting…");
  });
  socket.on("lobby:game-starting", () => {
    searching = false;
  });
  socket.on("lobby:reset", () => {
    searching = quick;
  });
  socket.on("lobby:room-joined", ({ room }: { room: Room }) => {
    clearTimeout(retry);
    pending = false;
    attempts = 0;
    assigned = room.id;
    searching = quick && room.status === "waiting";
    status("");
    joined(room);
  });
  socket.on("lobby:error", ({ code, message }) => {
    clearTimeout(retry);
    if (searching) {
      assigned = undefined;
      status("Finding opponents…");
      retry = setTimeout(join, Math.min(8000, 1000 * 2 ** attempts++));
      return;
    }
    status("");
    if (
      code === "ROOM_NOT_FOUND" ||
      code === "ROOM_FULL" ||
      code === "ROOM_IN_PROGRESS"
    ) {
      failed(
        quick
          ? "Match ended"
          : code === "ROOM_FULL"
            ? "This game is full"
            : code === "ROOM_IN_PROGRESS"
              ? "Game already started"
              : "Invite expired",
      );
    } else failed(message);
  });
  if (socket.connected) join();
  return () => {
    clearTimeout(retry);
    if (assigned && socket.connected)
      socket.emit("lobby:leave-room", { roomId: assigned });
  };
}
