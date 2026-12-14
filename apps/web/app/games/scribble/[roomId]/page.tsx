"use client";
import Icon from "@/components/Icon";
import Settings from "@/components/Settings";
import {bindMatch} from "@/lib/matchConnection";
import {MatchLobby,MatchResults} from "@/components/Match";
import {SKETCH_SECONDS, type Recap} from "@playarena/shared";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { useSessionStore } from "@/lib/store";
import { connectSocket, disconnectSocket } from "@/lib/socket";
import { sfx } from "@/lib/sounds";
import ScribbleCanvas from "@/components/scribble/Canvas";
import type { DrawPoint, DrawStroke } from "@playarena/shared";

type Phase = "lobby" | "countdown" | "choosing" | "drawing" | "round-end" | "game-end";

interface Player { sessionId: string; username: string; isHost: boolean; }
interface ScribblePlayer { sessionId: string; username: string; score: number; roundScore: number; hasGuessed: boolean; isDrawing: boolean; }

function avatarColor(name: string) {
  const hue = name.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return `hsl(${hue},62%,29%)`;
}

export default function ScribbleRoom() {
  const params = useParams<{ roomId: string }>();
  const router = useRouter();
  const route = params.roomId;
  const [roomId,setRoomId] = useState(route);
  const [connection,setConnection] = useState("");
  const session = useSessionStore((s) => s.session);

  const [phase, setPhase] = useState<Phase>("lobby");
  const [players, setPlayers] = useState<Player[]>([]);

  const [visibility, setVisibility] = useState<"public" | "private">(route==="quick"?"public":"private");
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [autoStartSeconds, setAutoStartSeconds] = useState<number | null>(null);
  const [gamePlayers, setGamePlayers] = useState<ScribblePlayer[]>([]);
  const [countdown, setCountdown] = useState(3);
  const [round, setRound] = useState(1);
  const [totalRounds, setTotalRounds] = useState(6);

  // Drawing state
  const [isDrawer, setIsDrawer] = useState(false);
  const [drawerUsername, setDrawerUsername] = useState("");
  const [wordChoices, setWordChoices] = useState<string[]>([]);
  const [myWord, setMyWord] = useState("");         // drawer knows the word
  const [hintPattern, setHintPattern] = useState(""); // guessers see _ _ _ _ _
  const [wordLength, setWordLength] = useState(0);
  const [timeLimit, setTimeLimit] = useState<number>(SKETCH_SECONDS);
  const [timeLeft, setTimeLeft] = useState<number>(SKETCH_SECONDS);
  const [canvasActive, setCanvasActive] = useState(false);
  const [strokes, setStrokes] = useState<DrawStroke[]>([]);
  const [remotePoints, setRemotePoints] = useState<DrawPoint[]>([]);

  const [votes,setVotes]=useState<string[]>([])
  const [recap,setRecap]=useState<Recap|null>(null)
  const [error,setError]=useState("")
  // Chat & guessing
  const [messages, setMessages] = useState<Array<{ username: string; text: string; type: "chat" | "close" | "correct" | "system"; timestamp: number }>>([]);
  const [guessInput, setGuessInput] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const socketRef = useRef<ReturnType<typeof connectSocket> | null>(null);
  const [myPoints, setMyPoints] = useState(0);
  const [hasGuessedCorrectly, setHasGuessedCorrectly] = useState(false);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);

  const showToast = useCallback((msg: string, ms = 2000) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), ms);
  }, []);

  useEffect(() => { if (!session) router.push("/"); }, [session, router]);

  useEffect(() => {
    if (!session) return;
    const socket = connectSocket();
    socketRef.current = socket;

    const leave = bindMatch(socket, {
      game:"scribble",route,status:setConnection,
      joined(room){
        setRoomId(room.id);
        setError("");setPlayers(room.players);
        setVisibility(room.visibility);setRoomCode(room.code);
        if(room.status==="waiting"){
          setPhase("lobby");setVotes([]);setAutoStartSeconds(null);
        }
        sfx.join();
      },
      failed(message){
        if(timerRef.current)clearInterval(timerRef.current);
        setError(message);setPhase("lobby");setPlayers([]);setRoomCode(null);
      }
    });
    socket.on("lobby:votes",data=>setVotes(data.votes))
    socket.on("lobby:reset",()=>{setPhase("lobby");setAutoStartSeconds(null);if(timerRef.current)clearInterval(timerRef.current)})
    function clock(seconds:number){
      if(timerRef.current)clearInterval(timerRef.current)
      const end=Date.now()+seconds*1000
      let last=seconds
      timerRef.current=setInterval(()=>{
        const left=Math.max(0,Math.ceil((end-Date.now())/1000))
        if(left!==last && (left===10 || (left>0&&left<=3)))sfx.tick()
        last=left;setTimeLeft(left)
        if(!left&&timerRef.current)clearInterval(timerRef.current)
      },200)
    }

    socket.on("lobby:player-joined", ({ player }) => {
      setPlayers((prev) => { const next = [...prev.filter((p) => p.sessionId !== player.sessionId), player]; return next; });
      sfx.join();
    });
    socket.on("lobby:player-left", ({ sessionId: sid }) => setPlayers((prev) => { const next = prev.filter((p) => p.sessionId !== sid); return next; }));
    socket.on("lobby:room-updated", ({ room }) => {
      setError("");setPlayers(room.players);

      setVisibility(room.visibility);
      if (room.code) setRoomCode(room.code);
    });

    // Auto-start for public rooms
    socket.on("lobby:auto-start", ({ secondsLeft }) => {
      setAutoStartSeconds(secondsLeft);
    });
    socket.on("lobby:auto-start-cancelled", () => {
      setAutoStartSeconds(null);
    });

    socket.on("lobby:game-starting", ({ countdown: c }) => {
      setPhase("countdown");setVotes([]);setRecap(null);setAutoStartSeconds(null)
      setCountdown(c);sfx.tick()
      if(timerRef.current)clearInterval(timerRef.current)
      timerRef.current=setInterval(()=>{if(--c>0){setCountdown(c);sfx.tick()}else if(timerRef.current)clearInterval(timerRef.current)},1000)
    })

    socket.on("scribble:round-start", ({ round: r, totalRounds: tr, drawerId, drawerUsername: dName, players }) => {
      setPhase("choosing");setGamePlayers(players);setMessages([]);setMyPoints(0);setGuessInput("");setTimeLeft(12);clock(12);
      setRound(r); setTotalRounds(tr);
      setIsDrawer(drawerId === session.sessionId);
      setDrawerUsername(dName);
      setMyWord(""); setHintPattern(""); setWordChoices([]); setStrokes([]); setRemotePoints([]);
      setCanvasActive(false); setHasGuessedCorrectly(false);
    })
        // Word choices only reach the drawer socket
    socket.on("scribble:word-choices", ({ drawerId, words }: { drawerId: string; words: string[] }) => {
      if (drawerId === session.sessionId) setWordChoices(words);
    });

    socket.on("scribble:word-chosen", (data: { word?: string; wordLength?: number; hintPattern?: string; isDrawer: boolean }) => {
      if (data.isDrawer && data.word) setMyWord(data.word);
      else { setWordLength(data.wordLength ?? 0); setHintPattern(data.hintPattern ?? ""); }
    });

    socket.on("scribble:drawer-word", ({ drawerId, word }: { drawerId: string; word: string }) => {
      if (drawerId === session.sessionId) setMyWord(word);
    });

    socket.on("scribble:drawing-started", ({ timeLimit: tl, wordLength: wl, hintPattern: hp }) => {
      setPhase("drawing"); setTimeLimit(tl); setWordLength(wl); setHintPattern(hp);
      setTimeLeft(tl); setCanvasActive(true);
      clock(tl)
      sfx.go();
    });

    socket.on("scribble:draw", ({ points }: { points: DrawPoint[] }) => {
      setRemotePoints(points);
    });

    socket.on("scribble:clear-canvas", () => {
      setStrokes([]); setRemotePoints([]);
    });

    socket.on("scribble:strokes-update", ({ strokes: newStrokes }: { strokes: DrawStroke[] }) => {
      setStrokes(newStrokes); setRemotePoints([]);
    });

    socket.on("scribble:hint", ({ pattern }: { pattern: string }) => {
      setHintPattern(pattern); sfx.pop();
    });

    socket.on("scribble:player-guessed", ({players,username:uname,points:pts})=>{
      setGamePlayers(players)
      setMessages((prev) => [...prev, { username: uname, text: `guessed the word! +${pts}`, type: "correct" as const, timestamp: Date.now() }]);
      sfx.correct();

    });

    socket.on("scribble:correct-guess", ({ points: pts }: { points: number }) => {
      setHasGuessedCorrectly(true);
      setMyPoints(pts);
      showToast(`Correct! +${pts} points`, 2500);

    });

    socket.on("scribble:close-guess", ({ text }: { text: string }) => {
      showToast(`So close! "${text}" is almost it...`, 2000);
      sfx.pop();
    });

    socket.on("scribble:chat", (msg: { username: string; text: string; type: "chat" | "close" | "correct"; timestamp: number }) => {
      setMessages((prev) => [...prev.slice(-79), { ...msg }]);
    });

    socket.on("scribble:round-end",(data:Recap)=>{
      if(timerRef.current)clearInterval(timerRef.current)
      setToast("");setRecap(data);setPhase(data.nextRoundIn?"round-end":"game-end")
      setCanvasActive(false)
      setGamePlayers((data.standings??[]).map(p=>({...p,score:p.totalScore,isDrawing:false,hasGuessed:false})))
    })
    socket.on("scribble:game-end",({interrupted})=>{
      if(!interrupted)return
      if(timerRef.current)clearInterval(timerRef.current)
      setRecap({interrupted:true,standings:[],word:"",nextRoundIn:0});setPhase("game-end")
    })
    // Reconnection — restore game state after tab switch / disconnect
    socket.on("scribble:rejoin-state", (state: {
      phase: string; round: number; totalRounds: number;
      drawerId: string; drawerUsername: string; isDrawer: boolean;
      word: string; hintPattern: string; wordLength: number;
      timeLimit: number; elapsed: number; strokes: DrawStroke[];
      players: Array<{ sessionId: string; username: string; score: number; roundScore: number; hasGuessed: boolean; isDrawing: boolean }>;
    }) => {
      setRound(state.round); setTotalRounds(state.totalRounds);
      setIsDrawer(state.isDrawer); setDrawerUsername(state.drawerUsername);
      setHintPattern(state.hintPattern); setWordLength(state.wordLength);
      setGamePlayers(state.players);
      if (state.isDrawer && state.word) setMyWord(state.word);

      if (state.phase === "drawing") {
        setPhase("drawing");
        setTimeLimit(state.timeLimit);
        const remaining = Math.max(0, state.timeLimit - state.elapsed);
        setTimeLeft(remaining); setCanvasActive(true);
        // Replay strokes on canvas
        setStrokes(state.strokes);
        clock(remaining)
        // Mark if we already guessed
        const me = state.players.find((p) => p.sessionId === session.sessionId);
        setHasGuessedCorrectly(!!me?.hasGuessed);setMyPoints(me?.roundScore??0);
      } else if (state.phase === "choosing") {
        setPhase("choosing");
      }
    });


    return () => {
      leave();
      socket.removeAllListeners();
      if (timerRef.current) clearInterval(timerRef.current);
      disconnectSocket();
    };
  }, [route, session, showToast]);

  // Auto-scroll chat
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);
  useEffect(() => { if (phase !== "drawing") setMobileChatOpen(false); }, [phase]);

  const isHost = players.find((p) => p.sessionId === session?.sessionId)?.isHost ?? false;
  const startGame = () => { socketRef.current?.emit("lobby:start-game", { roomId }); sfx.click(); };

  const chooseWord = (word: string) => {
    socketRef.current?.emit("scribble:choose-word", { roomId, word });
    sfx.click();
  };

  const sendDraw = useCallback((points: DrawPoint[]) => {
    if(points.some(p=>p.type==="start"))sfx.draw()
    socketRef.current?.emit("scribble:draw", { roomId, points });
  }, [roomId]);

  const sendClear = useCallback(() => {
    socketRef.current?.emit("scribble:clear-canvas", { roomId });
  }, [roomId]);

  const sendUndo = useCallback(() => {
    socketRef.current?.emit("scribble:undo", { roomId });
  }, [roomId]);

  const sendRedo = useCallback(() => {
    socketRef.current?.emit("scribble:redo", { roomId });
  }, [roomId]);

  const sendGuess = () => {
    const text = guessInput.trim();
    if (!text || hasGuessedCorrectly || isDrawer) return;
    socketRef.current?.emit("scribble:guess", { roomId, text });
    setGuessInput("");
    sfx.send();
  };

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
  const timerPct = timeLeft / timeLimit;

  if (!session) return null;
  const match={game:"scribble" as const,players,id:session.sessionId,votes,vote:()=>socketRef.current?.emit("lobby:vote",{roomId,ready:!votes.includes(session.sessionId)})}


  // Shared player list for scoreboard (game players or lobby players)
  const scoreboardPlayers = gamePlayers.length > 0 ? gamePlayers.filter(p=>players.some(other=>other.sessionId===p.sessionId)).sort((a,b)=>b.score-a.score) : players.map((p) => ({
    sessionId: p.sessionId, username: p.username, score: 0, roundScore: 0, hasGuessed: false, isDrawing: false,
  }));

  return (
    <div className="h-dvh flex flex-col relative gameSheet" style={{ maxHeight: "100dvh", overflow: "hidden" }}>

      {connection && phase!=="lobby" && <div className="reconnectShade" role="status"><strong>{connection}</strong><Link href="/games/scribble">Leave game</Link></div>}
      {/* Header */}
      <header className="relative z-10 flex items-center justify-between px-4 py-3 shrink-0 border-b" style={{ borderColor: "var(--border-subtle)" }}>
        <div className="navTools"><Link href="/games/scribble" className="flex items-center gap-1.5 hover:opacity-70 transition-opacity" onClick={() => sfx.click()}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          <span className="text-sm font-bold" style={{ color: "var(--text-muted)" }}>{phase==="lobby"&&route==="quick"&&!error?"Cancel":"Leave"}</span>
        </Link><Settings/></div>
        <div className="text-center">
          <div className="flex items-center gap-1.5 justify-center">
            <span style={{color:"var(--accent-warm)"}}><Icon name="scribble" size={21}/></span>
            <span className="text-base font-extrabold" style={{ color: "var(--text-primary)" }}>Scribble</span>
          </div>
          {phase === "drawing" && (
            <div className="flex items-center gap-2 justify-center mt-0.5">
              <span className="text-[11px] font-bold tabular-nums" style={{ color: timerLeft(timeLeft, timeLimit) }}>
                Round {round}/{totalRounds} · {formatTime(timeLeft)}
              </span>
              <div className="hidden sm:block w-20 h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-elevated)" }}>
                <motion.div className="h-full rounded-full" style={{ background: timerLeft(timeLeft, timeLimit), width: `${timerPct * 100}%` }} />
              </div>
            </div>
          )}
          {phase === "choosing" && (
            <p className="text-[11px] font-bold" style={{ color: "var(--accent-warm)" }}>
              {isDrawer ? "Choose a word" : `${drawerUsername} is choosing`} · {timeLeft}s
            </p>
          )}
        </div>
        <div className="w-16" />
      </header>

      {/* Toast */}
      <div className="relative z-50 flex justify-center pointer-events-none">
        <AnimatePresence>
          {toast && (
            <motion.div initial={{ opacity: 0, y: -16, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -16 }}
              className="absolute top-2 px-5 py-2.5 rounded-2xl text-sm font-bold z-50"
              style={{ background: "var(--text-primary)", color: "var(--bg-primary)", boxShadow: "0 8px 32px rgba(0,0,0,0.4)" }}>
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Main */}
      <div className="relative z-10 flex flex-1 overflow-hidden">
        {phase==="lobby"&&<MatchLobby {...match} connection={connection} error={error} code={roomCode} privateRoom={route!=="quick"&&visibility==="private"} host={isHost} start={startGame} seconds={autoStartSeconds}/>}
        {phase==="countdown"&&<div className="m-auto text-center"><p className="font-bold">Get ready</p><strong key={countdown} className="block text-7xl font-black text-emerald-700" style={{animation:"popScore .45s ease-out"}}>{countdown}</strong></div>}
        {/* === CHOOSING === */}
        {phase === "choosing" && (
          <div className="flex-1 flex flex-col items-center overflow-y-auto safeCenter gap-4 p-4">
            {isDrawer ? (
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="flex w-full max-w-5xl flex-col items-center gap-5">
                <div className="text-center">
                  <p className="text-lg font-extrabold mb-1" style={{ color: "var(--text-primary)" }}>Pick your word</p>
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>Others will try to guess what you draw</p>
                </div>
                <div className="grid w-full max-w-4xl gap-3 sm:grid-cols-3">
                  {wordChoices.map((word, i) => (
                    <motion.button key={word} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }}
                      onClick={() => chooseWord(word)} onMouseEnter={() => sfx.hover()}
                      className="game-card min-h-[88px] rounded-2xl px-4 py-4 text-center text-sm font-extrabold capitalize leading-snug whitespace-normal break-words cursor-pointer sm:min-h-[112px] sm:px-6 sm:text-base"
                      style={{
                        background: i === 0 ? "#e6f7ee" : i === 1 ? "#fff0d8" : "#f3ecfe",
                        border: `1.5px solid ${i === 0 ? "var(--accent-primary)" : i === 1 ? "var(--accent-warm)" : "var(--accent-soft)"}`,
                        color: i === 0 ? "var(--accent-primary)" : i === 1 ? "var(--accent-warm)" : "var(--accent-soft)",
                      }}>
                      <span className="block mb-2 text-xs uppercase tracking-widest">{["Easy","Medium","Challenge"][i]}</span>
                      <span className="text-xl">{word}</span>
                    </motion.button>
                  ))}
                </div>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>Easy word selected after 12 seconds</p>
              </motion.div>
            ) : (
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-center gap-4 text-center">
                <div className="text-5xl animate-float text-amber-800"><Icon name="scribble" size={46}/></div>
                <h3 className="text-lg font-extrabold" style={{ color: "var(--text-primary)" }}>{drawerUsername} is choosing a word...</h3>
                <div className="flex gap-1">
                  {[0, 1, 2].map((i) => (
                    <motion.div key={i} className="w-2 h-2 rounded-full" style={{ background: "var(--accent-warm)" }}
                      animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.25 }} />
                  ))}
                </div>
              </motion.div>
            )}
          </div>
        )}

        {/* === DRAWING === */}
        {phase === "drawing" && (
          <>
            {/* Left/Main: Canvas area (full on mobile, flex-1 on desktop) */}
            <div className="flex-1 flex flex-col p-2 sm:p-3 overflow-hidden" style={{ minWidth: 0 }}>
              <div className="flex items-center justify-between mb-1.5 px-1 shrink-0">
                <div className="text-center flex-1 min-w-0">
                  {isDrawer ? (
                    <div className="min-w-0">
                      <span className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>Your word: </span>
                      <span className="text-sm font-extrabold capitalize leading-snug whitespace-normal break-words sm:text-base" style={{ color: "var(--accent-warm)" }}>{myWord}</span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-center gap-x-1 gap-y-1 px-2">
                      {hintPattern.split(" ").map((ch, i) => (
                        <motion.span key={i} initial={ch !== "_" ? { scale: 1.4 } : {}} animate={{ scale: 1 }}
                          className="text-base font-black tracking-widest sm:text-lg"
                          style={{ color: ch !== "_" && ch !== "/" ? "var(--accent-primary)" : "var(--text-muted)", minWidth: ch === "/" ? 12 : 16, textAlign: "center" }}>
                          {ch === "/" ? " " : ch}
                        </motion.span>
                      ))}
                      <span className="text-xs ml-2" style={{ color: "var(--text-muted)" }}>({wordLength} letters)</span>
                    </div>
                  )}
                </div>
                {hasGuessedCorrectly && !isDrawer && (
                  <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="text-xs font-bold px-2 py-1 rounded-xl"
                    style={{ background: "rgba(78,205,196,0.15)", color: "var(--accent-primary)" }}>
                    <Icon name="check" size={14}/> +{myPoints}pts
                  </motion.div>
                )}
              </div>

              {/* Mobile player chips — compact row, hidden on desktop sidebar */}
              <div className="md:hidden flex items-center gap-1.5 overflow-x-auto pb-1 shrink-0">
                {scoreboardPlayers.map((p) => (
                  <div key={p.sessionId} className="flex items-center gap-1 px-2 py-0.5 rounded-lg shrink-0 text-[10px] font-bold"
                    style={{ background: p.isDrawing ? "rgba(255,209,102,0.15)" : p.hasGuessed ? "rgba(78,205,196,0.1)" : "var(--bg-card)",
                      border: "1px solid var(--border-subtle)", color: p.isDrawing ? "var(--accent-warm)" : p.hasGuessed ? "var(--accent-primary)" : "var(--text-secondary)" }}>
                    <div className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-bold"
                      style={{ background: avatarColor(p.username), color: "#fff" }}>{p.username[0].toUpperCase()}</div>
                    {p.username}
                    {p.isDrawing && <span><Icon name="pen" size={13}/></span>}
                    {p.hasGuessed && !p.isDrawing && <span><Icon name="check" size={14}/></span>}
                    <span className="ml-0.5" style={{ color: "var(--accent-warm)" }}>{p.score}</span>
                  </div>
                ))}
              </div>

              {/* Canvas */}
              <div className="flex-1 min-h-0">
                <ScribbleCanvas isDrawer={isDrawer} remotePoints={remotePoints} strokes={strokes}
                  onDraw={sendDraw} onClear={sendClear} onUndo={sendUndo} onRedo={sendRedo} active={canvasActive} />
              </div>

              {/* Guess input (non-drawer only) */}
              {!isDrawer && (
                <div className="flex gap-2 mt-2 shrink-0">
                  <input value={guessInput} onChange={(e) => setGuessInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && sendGuess()}
                    placeholder={hasGuessedCorrectly ? "You guessed it!" : "Type your guess..."}
                    disabled={hasGuessedCorrectly}
                    autoComplete="off" autoCorrect="off" className="min-w-0 flex-1 h-11 px-4 rounded-xl text-base font-semibold outline-none"
                    style={{ background: "var(--bg-tertiary)", border: "1px solid var(--border-default)", color: "var(--text-primary)" }}
                    maxLength={50} />
                  <button onClick={sendGuess} disabled={hasGuessedCorrectly || !guessInput.trim()}
                    className="btn-game h-10 px-4 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-40"
                    style={{ background: "var(--accent-primary)", color: "var(--bg-primary)" }}>
                    Guess
                  </button>
                </div>
              )}
            </div>

            {/* Desktop sidebar: Scoreboard + Chat (hidden on mobile) */}
            <aside className="hidden md:flex w-52 flex-col border-l shrink-0 overflow-hidden" style={{ borderColor: "var(--border-subtle)" }}>
              {/* Players */}
              <div className="p-3 border-b shrink-0" style={{ borderColor: "var(--border-subtle)" }}>
                <p className="text-[10px] font-black uppercase tracking-wider mb-2" style={{ color: "var(--text-muted)" }}>Players</p>
                <div className="flex flex-col gap-1">
                  {scoreboardPlayers.map((p) => (
                    <div key={p.sessionId} className="flex items-center gap-1.5 py-1 px-1.5 rounded-lg"
                      style={{ background: p.isDrawing ? "rgba(255,209,102,0.08)" : p.hasGuessed ? "rgba(78,205,196,0.06)" : "transparent" }}>
                      <div className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0"
                        style={{ background: avatarColor(p.username), color: "#fff" }}>
                        {p.username[0].toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] font-bold truncate" style={{ color: "var(--text-primary)" }}>{p.username}</span>
                          {p.isDrawing && <span className="text-[9px]"><Icon name="pen" size={13}/></span>}
                          {p.hasGuessed && <span className="text-[9px]"><Icon name="check" size={14}/></span>}
                        </div>
                        <span className="text-[10px] tabular-nums" style={{ color: "var(--accent-warm)" }}>{p.score+" pts"}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              {/* Chat */}
              <div className="flex-1 overflow-y-auto p-2 space-y-1" style={{ fontSize: 11 }}>
                {messages.length === 0 && (
                  <p className="text-center pt-4 text-xs" style={{ color: "var(--text-muted)" }}>Start guessing!</p>
                )}
                {messages.map((msg, i) => (
                  <motion.div key={i} initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }}
                    className="text-xs flex flex-wrap gap-x-1">
                    <span className="font-bold shrink-0" style={{ color: avatarColor(msg.username) }}>{msg.username}:</span>
                    <span style={{ color: msg.type === "correct" ? "var(--accent-primary)" : msg.type === "close" ? "var(--accent-warm)" : "var(--text-secondary)" }}>
                      {msg.text}
                    </span>
                  </motion.div>
                ))}
                <div ref={chatEndRef} />
              </div>
            </aside>

            {/* Mobile chat */}
            <button
              className="md:hidden fixed top-2 right-3 z-40 w-10 h-10 rounded-full flex items-center justify-center shadow-lg cursor-pointer"
              style={{ background: "var(--accent-warm)", color: "var(--bg-primary)", boxShadow: "0 4px 20px rgba(255,209,102,0.4)" }}
              onClick={() => setMobileChatOpen(true)}
              aria-label="Open chat">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
              </svg>
              {messages.length > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center"
                  style={{ background: "var(--accent-primary)", color: "var(--bg-primary)" }}>
                  {messages.length > 9 ? "9+" : messages.length}
                </span>
              )}
            </button>

            {/* Mobile chat bottom sheet */}
            <AnimatePresence>
              {mobileChatOpen && (
                <>
                  {/* Backdrop */}
                  <motion.div className="md:hidden fixed inset-0 z-40" style={{ background: "rgba(0,0,0,0.5)" }}
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    onClick={() => setMobileChatOpen(false)} />
                  {/* Sheet */}
                  <motion.div
                    className="md:hidden fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-3xl"
                    style={{ background: "var(--bg-secondary)", maxHeight: "70dvh", border: "1px solid var(--border-subtle)" }}
                    initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
                    transition={{ type: "spring", damping: 28, stiffness: 300 }}
                  >
                    {/* Handle + header */}
                    <div className="flex items-center justify-between px-4 py-3 border-b shrink-0" style={{ borderColor: "var(--border-subtle)" }}>
                      <div className="w-10 h-1 rounded-full mx-auto" style={{ background: "var(--border-default)", position: "absolute", left: "50%", transform: "translateX(-50%)", top: 10 }} />
                      <p className="text-sm font-extrabold" style={{ color: "var(--text-primary)" }}>Players &amp; Chat</p>
                      <button onClick={() => setMobileChatOpen(false)}
                        className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
                        aria-label="Close chat" style={{ background: "var(--bg-tertiary)", color: "var(--text-muted)" }}><Icon name="close" size={18}/></button>
                    </div>
                    {/* Scores strip */}
                    <div className="flex items-center gap-3 px-4 py-2 overflow-x-auto shrink-0 border-b" style={{ borderColor: "var(--border-subtle)" }}>
                      {scoreboardPlayers.map((p) => (
                        <div key={p.sessionId} className="flex flex-col items-center gap-0.5 shrink-0">
                          <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold relative"
                            style={{ background: avatarColor(p.username), color: "#fff" }}>
                            {p.username[0].toUpperCase()}
                            {p.isDrawing && <span className="absolute -bottom-0.5 -right-0.5 text-[10px]"><Icon name="pen" size={13}/></span>}
                            {p.hasGuessed && !p.isDrawing && <span className="absolute -bottom-0.5 -right-0.5 text-[9px]"><Icon name="check" size={14}/></span>}
                          </div>
                          <span className="text-[9px] font-bold truncate max-w-[3rem]" style={{ color: "var(--text-secondary)" }}>{p.username}</span>
                          <span className="text-[10px] font-black tabular-nums" style={{ color: "var(--accent-warm)" }}>{p.score}</span>
                        </div>
                      ))}
                    </div>
                    {/* Chat messages */}
                    <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                      {messages.length === 0 && (
                        <p className="text-center pt-4 text-xs" style={{ color: "var(--text-muted)" }}>Start guessing!</p>
                      )}
                      {messages.map((msg, i) => (
                        <div key={i} className="text-sm flex flex-wrap gap-x-1.5">
                          <span className="font-bold shrink-0" style={{ color: avatarColor(msg.username) }}>{msg.username}:</span>
                          <span style={{ color: msg.type === "correct" ? "var(--accent-primary)" : msg.type === "close" ? "var(--accent-warm)" : "var(--text-secondary)" }}>
                            {msg.text}
                          </span>
                        </div>
                      ))}
                      <div ref={chatEndRef} />
                    </div>
                    {/* Guess input in bottom sheet (non-drawer) */}
                    {!isDrawer && (
                      <div className="flex gap-2 p-3 border-t shrink-0" style={{ borderColor: "var(--border-default)" }}>
                        <input value={guessInput} onChange={(e) => setGuessInput(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && sendGuess()}
                          placeholder={hasGuessedCorrectly ? "You guessed it!" : "Guess the word..."}
                          disabled={hasGuessedCorrectly}
                          className="flex-1 h-10 px-3 rounded-xl text-sm font-semibold outline-none"
                          style={{ background: "var(--bg-tertiary)", border: "1px solid var(--border-default)", color: "var(--text-primary)" }}
                          maxLength={50} autoFocus />
                        <button onClick={() => { sendGuess(); setMobileChatOpen(false); }} disabled={hasGuessedCorrectly}
                          className="btn-game h-10 px-4 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-40"
                          style={{ background: "var(--accent-primary)", color: "var(--bg-primary)" }}>Send</button>
                      </div>
                    )}
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </>
        )}

        {(phase==="round-end"||phase==="game-end")&&recap&&<MatchResults {...match} recap={recap} round={round} total={totalRounds}/>}
      </div>


    </div>
  );
}

function timerLeft(timeLeft: number, timeLimit: number) {
  const pct = timeLeft / timeLimit;
  if (pct > 0.5) return "var(--accent-primary)";
  if (pct > 0.25) return "var(--accent-warm)";
  return "var(--accent-error)";
}
