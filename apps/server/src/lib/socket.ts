import type { Server as SocketIOServer } from 'socket.io';
import { verifyToken } from './auth';
import type { SessionStore } from './sessionStore';
import type { RoomStore } from './roomStore';
import { GROUP_WAIT, ROUND_BREAK, sanitizeText, validateChatMessage } from '@playarena/shared';
import type { DrawPoint, Direction } from '@playarena/shared';
import { WordleEngine } from '../engine/wordle';
import { ScribbleEngine } from '../engine/scribble';
import { TypeRushEngine } from '../engine/typerush';
import { PulseGridEngine } from '../engine/pulsegrid';
import { SyncShotEngine } from '../engine/syncshot';

const wordleEngine = new WordleEngine();
const scribbleEngine = new ScribbleEngine();
const typeRushEngine = new TypeRushEngine();
const pulseGridEngine = new PulseGridEngine();
const syncShotEngine = new SyncShotEngine();

// Timer references per room (game timers)
const roomTimers = new Map<string, ReturnType<typeof setTimeout>>();
// Auto-start timers for public/quick-match rooms
const autoStartTimers = new Map<string, { deadline:number; timer: ReturnType<typeof setTimeout>; countdown: ReturnType<typeof setInterval> }>();
const disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();

// Keep the last reveal only until the next round or the room is collected.
const reveals = new WeakMap<object, {event:string; data:import("@playarena/shared").Recap; until:number}>();
const votes = new Map<string, Set<string>>();
const RECONNECT_GRACE_MS = 15_000;

function clearRoomTimer(roomId: string) {
  const t = roomTimers.get(roomId);
  if (t) { clearTimeout(t); roomTimers.delete(roomId); }
}

function clearAutoStartTimer(roomId: string) {
  const ast = autoStartTimers.get(roomId);
  if (ast) {
    clearTimeout(ast.timer);
    clearInterval(ast.countdown);
    autoStartTimers.delete(roomId);
  }
}

function getDisconnectKey(roomId: string, sessionId: string) {
  return `${roomId}:${sessionId}`;
}

function clearDisconnectTimer(roomId: string, sessionId: string) {
  const key = getDisconnectKey(roomId, sessionId);
  const timer = disconnectTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    disconnectTimers.delete(key);
  }
}

function handleRoundEnd(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  const result = wordleEngine.endRound(roomId);
  if (!result) return;
  clearRoomTimer(roomId);

  const game = wordleEngine.getGame(roomId);
  if (!game) return;

  const done = game.status === 'finished';
  const reveal = {
    ...result, standings: wordleEngine.standings(roomId), nextRoundIn: done ? 0 : ROUND_BREAK
  };
  const room = roomStore.get(roomId);
  if(room) reveals.set(room, {event:'wordle:round-end',data:reveal,until:Date.now()+reveal.nextRoundIn*1000});
  io.to(roomId).emit('wordle:round-end', reveal);
  if (done) {
    io.to(roomId).emit('wordle:game-end', { finalRankings: wordleEngine.getFinalRankings(roomId) });
    roomStore.setStatus(roomId, 'finished');
    wordleEngine.removeGame(roomId);
  } else {
    roomTimers.set(roomId, setTimeout(() => startNextRound(io, roomId, roomStore), ROUND_BREAK * 1000));
  }
}

function startNextRound(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  const room = roomStore.get(roomId);
  if (!room) return;

  const players = room.players.map((p) => ({ sessionId: p.sessionId, username: p.username }));
  reveals.delete(room);
  const round = wordleEngine.startRound(roomId, players);
  if (!round) return;

  io.to(roomId).emit('wordle:round-start', {
    round: round.round,
    totalRounds: round.totalRounds,
    timeLimit: round.timeLimit,
    standings: wordleEngine.standings(roomId),
    wordLength: round.wordLength,
  });

  // Set round timer
  if (round.timeLimit > 0) {
    const timer = setTimeout(() => {
      handleRoundEnd(io, roomId, roomStore);
    }, round.timeLimit * 1000);
    roomTimers.set(roomId, timer);
  }
}

// ─── Scribble helpers ───

const CHOOSE_TIMEOUT_MS = 12_000; // 12s to pick a word before auto-choosing

function startScribbleRound(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  const room=roomStore.get(roomId);
  if(!room)return;
  const lastReveal = reveals.get(room);
  reveals.delete(room);
  const roundMeta = scribbleEngine.startRound(roomId);
  if (!roundMeta) {
    // If the last scheduled drawer left during the break, finalize the previous reveal.
    if (lastReveal) io.to(roomId).emit('scribble:round-end', {
      ...lastReveal.data, nextRoundIn: 0, standings: lastReveal.data.standings.filter(row => room.players.some(player=>player.sessionId===row.sessionId))
    });
    const finalRankings = scribbleEngine.getFinalRankings(roomId);
    io.to(roomId).emit('scribble:game-end', { finalRankings });
    roomStore.setStatus(roomId, 'finished');
    scribbleEngine.removeGame(roomId);
    return;
  }

  // Send round-start to all — non-drawers see word length only
  io.to(roomId).emit('scribble:round-start', {
    players: [...(scribbleEngine.getGame(roomId)?.players.values() ?? [])],
    round: roundMeta.round,
    totalRounds: roundMeta.totalRounds,
    drawerId: roundMeta.drawerId,
    drawerUsername: roundMeta.drawerUsername,
  });

  // Send word choices only to the drawer socket
  io.to('player:' + roundMeta.drawerId).emit('scribble:word-choices', {
    drawerId: roundMeta.drawerId,
    words: roundMeta.wordChoices,
  });

  // Auto-choose if drawer doesn't pick within CHOOSE_TIMEOUT_MS
  const game = scribbleEngine.getGame(roomId);
  if (game) {
    game.chooseTimer = setTimeout(() => {
      const result = scribbleEngine.autoChooseWord(
        roomId,
        (pattern) => io.to(roomId).emit('scribble:hint', { pattern }),
        () => handleScribbleRoundEnd(io, roomId, roomStore),
      );
      if (!result) return;
      const word = scribbleEngine.getGame(roomId)?.currentRound?.word ?? '';
      // Tell drawer their word was auto-chosen
      io.to(roomId).emit('scribble:word-chosen', { wordLength: result.wordLength, hintPattern: result.hintPattern, isDrawer: false });
      io.to(roomId).emit('scribble:drawing-started', { timeLimit: result.timeLimit, wordLength: result.wordLength, hintPattern: result.hintPattern });
      // Drawer special emit done via game:word-chosen with word field
      io.to('player:' + roundMeta.drawerId).emit('scribble:drawer-word', { drawerId: game.drawerOrder[game.drawerIndex], word });
    }, CHOOSE_TIMEOUT_MS);
  }
}

function handleScribbleRoundEnd(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  const result = scribbleEngine.endRound(roomId);
  if (!result) return;

  const reveal = {
    ...result, nextRoundIn: result.isGameOver ? 0 : ROUND_BREAK,
  };
  const room = roomStore.get(roomId);
  if(room) reveals.set(room, {event:'scribble:round-end',data:reveal,until:Date.now()+reveal.nextRoundIn*1000});
  io.to(roomId).emit('scribble:round-end', reveal);

  if (result.isGameOver) {
    const finalRankings = scribbleEngine.getFinalRankings(roomId);
    io.to(roomId).emit('scribble:game-end', { finalRankings });
    roomStore.setStatus(roomId, 'finished');
    scribbleEngine.removeGame(roomId);
  } else {
    roomTimers.set(roomId, setTimeout(() => startScribbleRound(io, roomId, roomStore), ROUND_BREAK * 1000));
  }
}

function depart(
  io: SocketIOServer,
  roomId: string,
  sessionId: string,
  username: string,
  roomStore: RoomStore,
) {
  clearDisconnectTimer(roomId, sessionId);

  const scribbleGame = scribbleEngine.getGame(roomId);
  if (scribbleGame) {
    const removal = scribbleEngine.removePlayer(roomId, sessionId);
    if (removal) {
      if (removal.playersLeft < 2) {
        clearRoomTimer(roomId);
        const room=roomStore.get(roomId);if(room)reveals.delete(room);
        io.to(roomId).emit('scribble:game-end', { interrupted: true, finalRankings: [] });
        roomStore.setStatus(roomId, 'finished');
        scribbleEngine.removeGame(roomId);
      } else if (removal.wasDrawer || scribbleEngine.isRoundOver(roomId)) {
        handleScribbleRoundEnd(io, roomId, roomStore);
      }
    }
  }

  const removedFromRoom = roomStore.removePlayer(roomId, sessionId);
  if (!removedFromRoom) return;

  io.to(roomId).emit('lobby:player-left', { sessionId, username });
  const updated = roomStore.get(roomId);
  votes.delete(roomId);
  io.to(roomId).emit('lobby:votes', { votes: [] });
  if (updated) {
    const current = wordleEngine.getGame(roomId)?.currentRound;
    if (current) {
      delete current.players[sessionId];
      if (updated.players.length < 2) {
        clearRoomTimer(roomId);
        reveals.delete(updated);
        wordleEngine.removeGame(roomId);
        roomStore.setStatus(roomId, 'finished');
        io.to(roomId).emit('wordle:game-end', { interrupted: true, finalRankings: [] });
      } else if (current.status === 'active' && wordleEngine.isRoundComplete(roomId)) {
        handleRoundEnd(io, roomId, roomStore);
      }
    }
    if (updated.status === 'starting') {
      clearRoomTimer(roomId);
      roomStore.setStatus(roomId, 'waiting');
      io.to(roomId).emit('lobby:reset');
      maybeStartAutoStart(io, roomId, roomStore);
    }
    io.to(roomId).emit('lobby:room-updated', { room: updated });
    maybeCancelAutoStart(io, roomId, roomStore);
  }
}

// ─── TypeRush helpers ───

function startTypeRushRound(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  const room = roomStore.get(roomId);
  if (!room) return;

  const players = room.players.map((p) => ({ sessionId: p.sessionId, username: p.username }));
  const roundData = typeRushEngine.startRound(roomId, players);
  
  if (!roundData) {
    // Game over
    const finalRankings = typeRushEngine.getFinalRankings(roomId);
    io.to(roomId).emit('typerush:game-end', { finalRankings });
    roomStore.setStatus(roomId, 'finished');
    typeRushEngine.removeGame(roomId);
    return;
  }

  io.to(roomId).emit('typerush:round-start', {
    round: roundData.round,
    totalRounds: roundData.totalRounds,
    text: roundData.text,
    words: roundData.words,
  });

  // Set round timeout (120s) so round doesn't hang if players don't finish
  clearRoomTimer(roomId);
  const timer = setTimeout(() => {
    if (!typeRushEngine.isRoundComplete(roomId)) {
      handleTypeRushRoundEnd(io, roomId, roomStore);
    }
  }, 120_000);
  roomTimers.set(roomId, timer);
}

function handleTypeRushRoundEnd(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  clearRoomTimer(roomId);
  const result = typeRushEngine.endRound(roomId);
  if (!result) return;

  io.to(roomId).emit('typerush:round-end', {
    rankings: result.rankings,
    nextRoundIn: result.isGameOver ? 0 : 5,
  });

  if (result.isGameOver) {
    const finalRankings = typeRushEngine.getFinalRankings(roomId);
    io.to(roomId).emit('typerush:game-end', { finalRankings });
    roomStore.setStatus(roomId, 'finished');
    typeRushEngine.removeGame(roomId);
  } else {
    setTimeout(() => startTypeRushRound(io, roomId, roomStore), 5000);
  }
}

// ─── PulseGrid helpers ───

function startPulseGridRound(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  const room = roomStore.get(roomId);
  if (!room) return;

  const players = room.players.map((p) => ({ sessionId: p.sessionId, username: p.username }));
  const roundData = pulseGridEngine.startRound(roomId, players);
  
  if (!roundData) {
    // Game over
    const finalRankings = pulseGridEngine.getFinalRankings(roomId);
    io.to(roomId).emit('pulsegrid:game-end', { finalRankings });
    roomStore.setStatus(roomId, 'finished');
    pulseGridEngine.removeGame(roomId);
    return;
  }

  io.to(roomId).emit('pulsegrid:round-start', {
    round: roundData.round,
    totalRounds: roundData.totalRounds,
    gridSize: roundData.gridSize,
    grid: roundData.grid,
    players: roundData.players,
    duration: roundData.duration,
  });

  // Start round timer
  const timer = setTimeout(() => {
    handlePulseGridRoundEnd(io, roomId, roomStore);
  }, roundData.duration * 1000);
  roomTimers.set(roomId, timer);
}

function handlePulseGridRoundEnd(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  clearRoomTimer(roomId);
  const result = pulseGridEngine.endRound(roomId);
  if (!result) return;

  io.to(roomId).emit('pulsegrid:round-end', {
    rankings: result.rankings,
    nextRoundIn: result.isGameOver ? 0 : 5,
  });

  if (result.isGameOver) {
    const finalRankings = pulseGridEngine.getFinalRankings(roomId);
    io.to(roomId).emit('pulsegrid:game-end', { finalRankings });
    roomStore.setStatus(roomId, 'finished');
    pulseGridEngine.removeGame(roomId);
  } else {
    setTimeout(() => startPulseGridRound(io, roomId, roomStore), 5000);
  }
}

// ─── SyncShot helpers ───

function startSyncShotRound(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  const room = roomStore.get(roomId);
  if (!room) return;

  const players = room.players.map((p) => ({ oddsId: p.sessionId, oddsName: p.username }));
  const roundData = syncShotEngine.startRound(roomId);
  
  if (!roundData) {
    // Game over
    const finalRankings = syncShotEngine.getFinalRankings(roomId);
    io.to(roomId).emit('syncshot:game-end', { finalRankings });
    roomStore.setStatus(roomId, 'finished');
    syncShotEngine.cleanup(roomId);
    return;
  }

  const game = syncShotEngine.getGameState(roomId);
  if (!game) return;

  io.to(roomId).emit('syncshot:round-start', {
    roundNumber: game.currentRound,
    players: roundData.players,
    settings: game.settings,
  });

  // Countdown before starting
  let countdown = 3;
  const countdownInterval = setInterval(() => {
    countdown--;
    io.to(roomId).emit('game:countdown', { count: countdown });
    if (countdown <= 0) {
      clearInterval(countdownInterval);
      syncShotEngine.markRoundActive(roomId);
      
      // Start tick loop
      syncShotEngine.startTick(roomId, (state) => {
        io.to(roomId).emit('syncshot:tick', {
          players: state.players,
          activeTarget: state.activeTarget,
          targetsHit: state.targetsHit,
          targetsSpawned: state.targetsSpawned,
        });
      });

      // Start spawning targets
      syncShotEngine.startSpawning(
        roomId,
        (target) => {
          io.to(roomId).emit('syncshot:target-spawn', { target });
        },
        () => {
          handleSyncShotRoundEnd(io, roomId, roomStore);
        }
      );
    }
  }, 1000);
}

function handleSyncShotRoundEnd(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  syncShotEngine.stopTick(roomId);
  syncShotEngine.stopSpawning(roomId);
  const result = syncShotEngine.endRound(roomId);
  if (!result) return;

  const isGameOver = syncShotEngine.isGameOver(roomId);
  const finalResults = isGameOver ? syncShotEngine.getFinalRankings(roomId) : undefined;

  io.to(roomId).emit('syncshot:round-end', {
    roundNumber: syncShotEngine.getGameState(roomId)?.currentRound ?? 0,
    results: result,
    isGameOver,
    finalResults,
  });

  if (isGameOver) {
    roomStore.setStatus(roomId, 'finished');
    syncShotEngine.cleanup(roomId);
  } else {
    setTimeout(() => startSyncShotRound(io, roomId, roomStore), 5000);
  }
}

/** Shared game-start logic used by both manual start and auto-start */
function doStartGame(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  const room = roomStore.get(roomId);
  if (!room || room.status !== 'waiting') return;
  if (room.players.length < 2) return;

  clearAutoStartTimer(roomId);

  votes.delete(roomId);
  reveals.delete(room);
  roomStore.setStatus(roomId, 'starting');
  io.to(roomId).emit('lobby:game-starting', { countdown: 3 });
  roomTimers.set(roomId, setTimeout(() => {
    roomTimers.delete(roomId);
    if (room.status !== 'starting' || room.players.length < 2) return;
    roomStore.setStatus(roomId, 'in_progress');
    if (room.game === 'wordle') {
      wordleEngine.createGame(roomId, room.players);
      startNextRound(io, roomId, roomStore);
    } else {
      scribbleEngine.createGame(roomId, room.players);
      startScribbleRound(io, roomId, roomStore);
    }
  }, 3000));
}

function maybeStartAutoStart(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  const room = roomStore.get(roomId);
  if (room?.visibility !== 'public' || room.status !== 'waiting' || room.players.length < 3) return;
  const running = autoStartTimers.get(roomId);
  if (running) {
    io.to(roomId).emit('lobby:auto-start',{secondsLeft:Math.max(0,Math.ceil((running.deadline-Date.now())/1000))});
    return;
  }
  const deadline = Date.now() + GROUP_WAIT * 1000;
  const tick = () => io.to(roomId).emit('lobby:auto-start', {
    secondsLeft: Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
  });
  tick();
  const countdown = setInterval(tick, 1000);
  const timer = setTimeout(() => {
    clearAutoStartTimer(roomId);
    if (room.players.length >= 3) doStartGame(io, roomId, roomStore);
  }, GROUP_WAIT * 1000);
  autoStartTimers.set(roomId, { timer, countdown, deadline });
}

function maybeCancelAutoStart(io: SocketIOServer, roomId: string, roomStore: RoomStore) {
  if ((roomStore.get(roomId)?.players.length ?? 0) >= 3) return;
  clearAutoStartTimer(roomId);
  io.to(roomId).emit('lobby:auto-start-cancelled');
}

export function setupSocketIO(
  io: SocketIOServer,
  sessionStore: SessionStore,
  roomStore: RoomStore,
): void {
  // Auth middleware
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token || typeof token !== 'string') {
      return next(new Error('AUTH_REQUIRED'));
    }
    const payload = verifyToken(token);
    if (!payload) {
      return next(new Error('AUTH_FAILED'));
    }
    if (!sessionStore.get(payload.sub)) {
      // Session lost after server restart — recreate from valid JWT claims
      const now = Date.now();
      sessionStore.create({
        sessionId: payload.sub,
        username: payload.username,
        createdAt: now,
        lastSeenAt: now,
      });
    }
    socket.data.sessionId = payload.sub;
    socket.data.username = payload.username;
    sessionStore.touch(payload.sub);
    next();
  });

  io.on('connection', (socket) => {
    const { sessionId, username } = socket.data;
    socket.join('player:' + sessionId);
    socket.emit('connected', { sessionId, username });

    // ─── Lobby Events ───

    socket.on('lobby:join-room', (data: { roomId?: string; code?: string; quick?: string }) => {
      if (socket.data.currentRoomId && socket.data.currentRoomId !== data.roomId) return;
      let reserved=false;
      let room;
      if (data.quick === 'wordle' || data.quick === 'scribble') {
        const player={sessionId,username,isHost:false,joinedAt:Date.now()};
        room=roomStore.quickMatch(data.quick,player,data.roomId);
        reserved=room.players.includes(player);
      } else if (data.roomId) {
        room = roomStore.get(data.roomId);
      } else if (data.code) {
        room = roomStore.getByCode(data.code);
      }

      if (!room) {
        socket.emit('lobby:error', { code: 'ROOM_NOT_FOUND', message: 'Room not found' });
        return;
      }

      clearDisconnectTimer(room.id, sessionId);

      if (room.status !== 'waiting' && room.players.some(p=>p.sessionId===sessionId)) {
        socket.join(room.id);
        socket.data.currentRoomId=room.id;
        socket.emit('lobby:room-joined',{room});
        socket.emit('lobby:votes',{votes:[...(votes.get(room.id)??[])]});
        const reveal=reveals.get(room);
        if(reveal){
          socket.emit(reveal.event,{...reveal.data,nextRoundIn:Math.max(0,Math.ceil((reveal.until-Date.now())/1000))});
          return;
        }
        const r=wordleEngine.getGame(room.id)?.currentRound;
        if(r?.players[sessionId]){
          socket.emit('wordle:round-start',{
            round:r.round,totalRounds:r.totalRounds,wordLength:r.wordLength,
            timeLimit:Math.max(0,r.timeLimit-Math.floor((Date.now()-r.startedAt)/1000)),
            standings:wordleEngine.standings(room.id),self:r.players[sessionId]
          });
          for(const p of Object.values(r.players)){
            if(p.sessionId===sessionId)continue;
            for(const g of p.guesses)socket.emit('wordle:opponent-guess',{sessionId:p.sessionId,username:p.username,attempt:g.attempt,feedback:g.feedback});
            if(p.solved)socket.emit('wordle:player-solved',{sessionId:p.sessionId,username:p.username,attempt:p.solvedAttempt});
          }
          return;
        }
        if (room.status==='starting')return;
      }

      if (room.status !== 'waiting') {
        const scribbleGame = scribbleEngine.getGame(room.id);
        const gameState = scribbleGame ? scribbleEngine.getGameState(room.id, sessionId) : null;
        const wasInGame = scribbleGame?.players?.has(sessionId);

        if (wasInGame && gameState) {
          socket.emit('scribble:rejoin-state', gameState);
          if (gameState.isDrawer && gameState.phase === 'choosing') {
            socket.emit('scribble:word-choices', { drawerId: sessionId, words: scribbleGame?.currentRound?.wordChoices });
          }
          return;
        }

        socket.emit('lobby:error', { code: 'ROOM_IN_PROGRESS', message: 'Game already started' });
        return;
      }

      // Quick Match has already reserved the seat. Invites still need one.
      const alreadyInRoom = room.players.some((p) => p.sessionId === sessionId);

      if (!alreadyInRoom) {
        if (room.players.length >= room.maxPlayers) {
          socket.emit('lobby:error', { code: 'ROOM_FULL', message: 'Room is full' });
          return;
        }

        const added = roomStore.addPlayer(room.id, {
          sessionId,
          username,
          isHost: false,
          joinedAt: Date.now(),
        });

        if (!added) {
          socket.emit('lobby:error', { code: 'ROOM_FULL', message: 'Could not join room' });
          return;
        }

      }
      if (!alreadyInRoom || reserved) {
        socket.to(room.id).emit('lobby:player-joined', { player: { sessionId, username, isHost: false, joinedAt: Date.now() } });
        socket.to(room.id).emit('lobby:room-updated', { room: roomStore.get(room.id) });
      }

      socket.join(room.id);
      socket.data.currentRoomId = room.id;
      socket.emit('lobby:room-joined', { room: roomStore.get(room.id) });

      if (!alreadyInRoom || reserved) votes.delete(room.id);
      io.to(room.id).emit('lobby:votes', { votes: [...(votes.get(room.id) ?? [])] });
      maybeStartAutoStart(io, room.id, roomStore);
    });

    // A reload can connect the replacement tab before the old socket closes.
    const stillPresent = (id:string) => [...(io.sockets.adapter.rooms.get(id) ?? [])].some(
      sid => sid !== socket.id && io.sockets.sockets.get(sid)?.data.sessionId === sessionId
    );

    socket.on('lobby:leave-room', (data: { roomId: string }) => {
      if (socket.data.currentRoomId!==data.roomId)return;
      clearDisconnectTimer(data.roomId, sessionId);
      socket.leave(data.roomId);
      socket.data.currentRoomId = undefined;
      if (!stillPresent(data.roomId)) depart(io, data.roomId, sessionId, username, roomStore);
    });

    socket.on('lobby:vote', ({roomId, ready}: {roomId:string; ready:boolean}) => {
      const room = roomStore.get(roomId);
      if (!room || room.players.length < 2 || !room.players.some(p => p.sessionId === sessionId)) return;
      if (room.status !== 'finished' && !(room.status === 'waiting' && room.visibility === 'public' && room.players.length === 2)) return;
      const roster = votes.get(roomId) ?? new Set<string>();
      if (ready) roster.add(sessionId);
      else roster.delete(sessionId);
      votes.set(roomId, roster);
      io.to(roomId).emit('lobby:votes', { votes: [...roster] });
      if (room.players.every(p => roster.has(p.sessionId))) {
        roomStore.setStatus(roomId, 'waiting');
        doStartGame(io, roomId, roomStore);
      }
    });

    socket.on('lobby:start-game', (data: { roomId: string }) => {
      const room = roomStore.get(data.roomId);
      if (!room) return;
      // Only allow manual start for private rooms
      if (room.visibility === 'public') {
        socket.emit('lobby:error', { code: 'AUTO_START', message: 'Public rooms start automatically' });
        return;
      }
      if (room.hostSessionId !== sessionId) {
        socket.emit('lobby:error', { code: 'NOT_HOST', message: 'Only the host can start' });
        return;
      }
      if (room.players.length < 2) {
        socket.emit('lobby:error', { code: 'INVALID_INPUT', message: 'Need at least 2 players to start' });
        return;
      }

      doStartGame(io, data.roomId, roomStore);
    });

    // ─── Wordle Game Events ───

    socket.on('wordle:guess', (data: { roomId: string; word: string }) => {
      const result = wordleEngine.submitGuess(data.roomId, sessionId, data.word);

      if (!result.ok) {
        socket.emit('wordle:error', { code: result.error ?? 'UNKNOWN', message: result.error ?? 'Unknown error' });
        return;
      }

      io.to(data.roomId).emit('wordle:scores', { standings: wordleEngine.standings(data.roomId) });
      socket.emit('wordle:guess-result', {
        word: data.word.toLowerCase(),
        feedback: result.feedback!,
        attempt: result.attempt!,
      });

      // Broadcast opponent progress (feedback only, no letters)
      socket.to(data.roomId).emit('wordle:opponent-guess', {
        sessionId,
        username,
        attempt: result.attempt!,
        feedback: result.feedback!,
      });

      // If player solved, notify everyone
      if (result.solved) {
        const game = wordleEngine.getGame(data.roomId);
        const playerState = game?.currentRound?.players[sessionId];
        io.to(data.roomId).emit('wordle:player-solved', {
          sessionId,
          username,
          attempt: result.attempt!,
          timeTaken: playerState?.solvedTime ?? 0,
        });
      }

      // Check if round is complete (all solved or maxed out)
      if (wordleEngine.isRoundComplete(data.roomId)) {
        handleRoundEnd(io, data.roomId, roomStore);
      }
    });

    socket.on('wordle:request-hint', (data: { roomId: string }) => {
      const result = wordleEngine.useHint(data.roomId, sessionId);
      if (!result.ok) {
        socket.emit('wordle:error', { code: result.error ?? 'UNKNOWN', message: result.error ?? '' });
        return;
      }
      socket.emit('wordle:hint', {
        suggestions: result.suggestions ?? [],
        reasoning: result.reasoning ?? '',
        penalty: result.penalty ?? 0,
      });
    });

    socket.on('wordle:typing', (data: { roomId: string; isTyping: boolean }) => {
      socket.to(data.roomId).emit('wordle:typing', { sessionId, isTyping: data.isTyping });
    });

    // ─── Scribble Game Events ───

    socket.on('scribble:choose-word', (data: { roomId: string; word: string }) => {
      const result = scribbleEngine.chooseWord(
        data.roomId,
        sessionId,
        data.word,
        (pattern) => {
          io.to(data.roomId).emit('scribble:hint', { pattern });
        },
        () => {
          handleScribbleRoundEnd(io, data.roomId, roomStore);
        },
      );
      if (!result) return;
      // Tell drawer their own word, tell guessers the pattern only
      socket.emit('scribble:word-chosen', { word: data.word === '__auto__' ? scribbleEngine.getGame(data.roomId)?.currentRound?.word : data.word, isDrawer: true });
      socket.to(data.roomId).emit('scribble:word-chosen', {
        wordLength: result.wordLength,
        hintPattern: result.hintPattern,
        isDrawer: false,
      });
      io.to(data.roomId).emit('scribble:drawing-started', {
        timeLimit: result.timeLimit,
        wordLength: result.wordLength,
        hintPattern: result.hintPattern,
      });
    });

    socket.on('scribble:draw', (data: { roomId: string; points: DrawPoint[] }) => {
      const game = scribbleEngine.getGame(data.roomId);
      if (!game?.currentRound || game.currentRound.drawerId !== sessionId) return;
      for (const pt of data.points) scribbleEngine.recordDrawPoint(data.roomId, sessionId, pt);
      socket.to(data.roomId).emit('scribble:draw', { points: data.points });
      if (data.points.some((pt) => pt.type === 'end' || pt.type === 'shape' || pt.type === 'fill')) {
        io.to(data.roomId).emit('scribble:strokes-update', { strokes: game.currentRound.strokes });
      }
    });

    socket.on('scribble:clear-canvas', (data: { roomId: string }) => {
      const cleared = scribbleEngine.clearCanvas(data.roomId, sessionId);
      if (cleared) io.to(data.roomId).emit('scribble:clear-canvas');
    });

    socket.on('scribble:undo', (data: { roomId: string }) => {
      const strokes = scribbleEngine.undoStroke(data.roomId, sessionId);
      if (strokes) io.to(data.roomId).emit('scribble:strokes-update', { strokes });
    });

    socket.on('scribble:redo', (data: { roomId: string }) => {
      const strokes = scribbleEngine.redoStroke(data.roomId, sessionId);
      if (strokes) io.to(data.roomId).emit('scribble:strokes-update', { strokes });
    });

    socket.on('scribble:guess', (data: { roomId: string; text: string }) => {
      if (!data.text?.trim()) return;
      const game = scribbleEngine.getGame(data.roomId);
      if (!game) return;

      const result = scribbleEngine.submitGuess(data.roomId, sessionId, data.text);

      if (!result) return;
      if (result.correct) {
        // Tell guesser their score, tell everyone else who guessed correctly
        socket.emit('scribble:correct-guess', { points: result.points, totalScore: scribbleEngine.getGame(data.roomId)?.players.get(sessionId)?.score ?? 0 });
        io.to(data.roomId).emit('scribble:player-guessed', {
          players: [...game.players.values()],
          sessionId, username, points: result.points, guessedCount: result.guessedCount,
        });
        if (result.allGuessed) handleScribbleRoundEnd(io, data.roomId, roomStore);
      } else if (result.close) {
        socket.emit('scribble:close-guess', { text: data.text });
        // Show as garbled in chat for others (don't reveal the attempt)
        io.to(data.roomId).emit('scribble:chat', {
          sessionId, username,
          text: 'Almost guessed it',
          timestamp: Date.now(),
          type: 'close',
        });
      } else {
        // Broadcast guess as chat
        const validation = validateChatMessage(data.text);
        if (!validation.ok) return;
        io.to(data.roomId).emit('scribble:chat', {
          sessionId, username,
          text: sanitizeText(data.text.trim()),
          timestamp: Date.now(),
          type: 'chat',
        });
      }
    });

    // ─── TypeRush Game Events ───

    socket.on('typerush:progress', (data: { roomId: string; charsTyped: number; errors: number; currentWord: number }) => {
      const result = typeRushEngine.updateProgress(data.roomId, sessionId, data.charsTyped, data.errors, data.currentWord);
      if (!result) return;

      // Broadcast progress to all players
      io.to(data.roomId).emit('typerush:player-progress', {
        sessionId,
        progress: result.progress,
        wpm: result.wpm,
        charsTyped: data.charsTyped,
      });

      // Notify about glitch effects
      if (result.speedBoost) {
        io.to(data.roomId).emit('typerush:speed-boost', { sessionId, bonus: result.speedBoost });
      }
      if (result.trapPenalty) {
        io.to(data.roomId).emit('typerush:trap-triggered', { sessionId, penalty: result.trapPenalty });
      }
    });

    socket.on('typerush:finished', (data: { roomId: string; totalTime: number; errors: number }) => {
      const result = typeRushEngine.playerFinished(data.roomId, sessionId, data.totalTime, data.errors);
      if (!result) return;

      io.to(data.roomId).emit('typerush:player-finished', {
        sessionId,
        username,
        position: result.position,
        wpm: result.wpm,
        accuracy: result.accuracy,
        time: result.time,
      });

      // Check if round is complete
      if (typeRushEngine.isRoundComplete(data.roomId)) {
        handleTypeRushRoundEnd(io, data.roomId, roomStore);
      }
    });

    // ─── PulseGrid Game Events ───

    socket.on('pulsegrid:pulse', (data: { roomId: string; x: number; y: number; overcharge?: boolean }) => {
      const result = pulseGridEngine.pulse(data.roomId, sessionId, data.x, data.y, data.overcharge ?? false);
      if (!result) {
        socket.emit('pulsegrid:error', { code: 'INVALID', message: 'Invalid pulse' });
        return;
      }
      
      if (result.cooldownError) {
        socket.emit('pulsegrid:error', { code: 'COOLDOWN', message: 'Pulse on cooldown' });
        return;
      }

      // Broadcast pulse result to all players
      io.to(data.roomId).emit('pulsegrid:pulse-result', {
        sessionId,
        x: data.x,
        y: data.y,
        radius: result.radius,
        capturedCells: result.capturedCells,
        overcharge: data.overcharge ?? false,
      });

      // Send updated scores
      const scores = pulseGridEngine.getScores(data.roomId);
      if (scores) {
        io.to(data.roomId).emit('pulsegrid:score-update', { scores });
      }
    });

    // ─── SyncShot Game Events ───

    socket.on('syncshot:move', (data: { roomId: string; position: { x: number; y: number } }) => {
      syncShotEngine.updateCursorPosition(data.roomId, sessionId, data.position);
    });

    socket.on('syncshot:shoot', (data: { roomId: string; position: { x: number; y: number } }) => {
      const result = syncShotEngine.shoot(data.roomId, sessionId, data.position);
      if (!result) return;

      if (result.hit && result.target) {
        io.to(data.roomId).emit('syncshot:target-hit', {
          targetId: result.target.id,
          hitBy: sessionId,
          hitTime: result.target.hitTime,
          points: result.points ?? 0,
          speedBonus: result.speedBonus ?? 0,
          accuracyBonus: result.accuracyBonus ?? 0,
        });
      } else {
        socket.emit('syncshot:miss', { playerId: sessionId, position: data.position });
      }
    });

    // ─── Chat Events ───

    socket.on('chat:message', (data: { roomId: string; text: string }) => {
      const validation = validateChatMessage(data.text);
      if (!validation.ok) return;

      const sanitized = sanitizeText(data.text.trim());
      io.to(data.roomId).emit('chat:message', {
        sessionId,
        username,
        text: sanitized,
        timestamp: Date.now(),
      });
    });

    socket.on('disconnect', () => {
      sessionStore.touch(sessionId);
      const currentRoomId = socket.data.currentRoomId as string | undefined;
      if (!currentRoomId || stillPresent(currentRoomId)) return;

      // Brief network drops must not forfeit a match.
      const scribbleGame = scribbleEngine.getGame(currentRoomId);
      if (scribbleGame?.players.has(sessionId) || wordleEngine.getGame(currentRoomId)?.currentRound?.players[sessionId]) {
        clearDisconnectTimer(currentRoomId, sessionId);
        const key = getDisconnectKey(currentRoomId, sessionId);
        const timer = setTimeout(() => {
          depart(io, currentRoomId, sessionId, username, roomStore);
          disconnectTimers.delete(key);
        }, RECONNECT_GRACE_MS);
        disconnectTimers.set(key, timer);
        return;
      }

      depart(io, currentRoomId, sessionId, username, roomStore);
    });
  });
}
