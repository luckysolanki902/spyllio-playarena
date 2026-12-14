import test from "node:test";
import assert from "node:assert/strict";
import { rankByTotal } from "@playarena/shared";
import { ScribbleEngine } from "./scribble";
import { WordleEngine } from "./wordle";

const players = Array.from({ length: 8 }, (_, i) => ({
  username: "User" + i,
  sessionId: String(i),
}));
function sketch(n: number) {
  const engine = new ScribbleEngine();
  engine.createGame("a", players.slice(0, n));
  const round = engine.startRound("a")!;
  const word = round.wordChoices[0];
  const game = engine.getGame("a")!;
  const guessers = [...game.players.keys()].filter(
    (id) => id !== round.drawerId,
  );
  engine.chooseWord(
    "a",
    round.drawerId,
    word,
    () => {},
    () => {},
  );
  return { engine, game, round, word, guessers };
}
test("Every player draws the same number of times for all supported rosters", () => {
  for (let n = 2; n <= 8; n++) {
    const { game, engine } = sketch(n);
    for (const id of game.players.keys())
      assert.equal(
        game.schedule.filter((p) => p === id).length,
        n <= 3 ? 2 : 1,
      );
    engine.removeGame("a");
  }
});
test("Duel points belong to the guesser alone and roles alternate", () => {
  const { engine, game, round, word, guessers } = sketch(2);
  assert.equal(engine.submitGuess("a", round.drawerId, word), null);
  assert.equal(round.timeLimit, 150);
  game.currentRound!.startedAt = Date.now() - 75000;
  assert.equal(engine.submitGuess("a", guessers[0], word)?.points, 150);
  assert.equal(engine.submitGuess("a", guessers[0], word), null);
  const result = engine.endRound("a")!;
  assert.deepEqual(
    result.standings.map((p) => [p.sessionId, p.totalScore]),
    [
      [guessers[0], 150],
      [round.drawerId, 0],
    ],
  );
  assert.equal(engine.endRound("a"), null);
  const next = engine.startRound("a")!;
  assert.equal(next.drawerId, guessers[0]);
  engine.chooseWord(
    "a",
    next.drawerId,
    next.wordChoices[0],
    () => {},
    () => {},
  );
  engine.submitGuess("a", round.drawerId, next.wordChoices[0]);
  assert.equal(engine.endRound("a")!.standings[0].sessionId, round.drawerId);
});
test("Only a strict majority earns the artist one award, at reveal", () => {
  for (const count of [1, 2]) {
    const { engine, game, round, word, guessers } = sketch(3);
    for (const id of guessers.slice(0, count))
      engine.submitGuess("a", id, word);
    const drawer = game.players.get(round.drawerId)!;
    assert.equal(drawer.score, 0);
    engine.endRound("a");
    assert.equal(drawer.score, count === 2 ? 100 : 0);
    assert.equal(engine.endRound("a"), null);
  }
});
test("Expired sketches and Wordle guesses earn nothing", () => {
  const { engine, game, word, guessers } = sketch(4);
  game.currentRound!.startedAt -= 150000;
  assert.equal(engine.submitGuess("a", guessers[0], word), null);
  engine.removeGame("a");
  const e = new WordleEngine();
  e.createGame("a", players.slice(0, 2));
  const r = e.startRound("a", players.slice(0, 2))!;
  assert.equal(r.timeLimit, 300);
  r.startedAt -= 301000;
  assert.equal(e.submitGuess("a", "0", r.word).ok, false);
  assert.deepEqual(
    rankByTotal(e.standings("a")).map((p) => [p.rank, p.tied]),
    [
      [1, true],
      [1, true],
    ],
  );
});
test("Wordle accuracy beats speed, partial points replaced on solve, totals counted once", () => {
  const e = new WordleEngine();
  e.createGame("a", players.slice(0, 3));
  const round = e.startRound("a", players.slice(0, 3))!;
  round.word = "plane";
  assert.equal(e.submitGuess("a", "0", "plant").score, 80);
  assert.equal(e.submitGuess("a", "0", "PLANT").ok, false);
  assert.equal(e.submitGuess("a", "0", "plane").score, 950);
  round.startedAt -= 290000;
  for (const id of ["1", "2"])
    assert.ok(e.submitGuess("a", id, "plane").score! > 950);
  e.endRound("a");
  assert.deepEqual(
    rankByTotal(e.standings("a")).map((p) => p.rank),
    [1, 1, 3],
  );
  assert.equal(e.standings("a")[2].totalScore, 950);
  assert.equal(e.endRound("a"), null);
  const next = e.startRound("a", players.slice(0, 3))!;
  assert.notEqual(next.word, "plane");
  e.submitGuess("a", "0", next.word);
  assert.equal(e.standings("a")[0].streak, 2);
  assert.equal(e.standings("a")[0].totalScore, 2050);
});

import { RoomStore } from "../lib/roomStore";
test("Quick Match fills only available public seats, even with a stale ID", () => {
  const store = new RoomStore();
  const seat = (i: number) => ({
    ...players[i],
    joinedAt: Date.now(),
    isHost: false,
  });
  const first = store.quickMatch("wordle", seat(0), "deleted");
  for (let i = 1; i < 6; i++)
    assert.equal(store.quickMatch("wordle", seat(i)).id, first.id);
  const overflow = store.quickMatch("wordle", seat(6), first.id);
  assert.notEqual(overflow.id, first.id);
  assert.equal(first.players.length, 6);
  assert.equal(store.quickMatch("wordle", seat(0)).id, first.id);
  store.setStatus(overflow.id, "starting");
  const fresh = store.quickMatch("wordle", seat(7), overflow.id);
  assert.notEqual(fresh.id, overflow.id);
  const scribble = store.quickMatch("scribble", seat(7), fresh.id);
  assert.equal(scribble.game, "scribble");
  store.delete(first.id);
  assert.equal(store.quickMatch("wordle", seat(0), first.id).id, fresh.id);
});
