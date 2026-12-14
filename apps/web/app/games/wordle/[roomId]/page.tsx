"use client";
import Icon from "@/components/Icon";
import Settings from "@/components/Settings";
import {bindMatch} from "@/lib/matchConnection";
import {MatchLobby,MatchResults} from "@/components/Match";
import type {Recap,Standing} from "@playarena/shared";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import Guide from "@/components/wordle/Guide";
import WordleBoard from "@/components/wordle/Board";
import Keyboard from "@/components/wordle/Keyboard";
import { isValidWord, getKeyboardState } from "@/lib/wordle";
import { useSessionStore } from "@/lib/store";
import { connectSocket, disconnectSocket } from "@/lib/socket";
import { sfx } from "@/lib/sounds";
import type { LetterFeedback } from "@playarena/shared";

const WORD_LENGTH_DEFAULT = 5;
const MAX_ATTEMPTS = 6;

type Phase = "lobby" | "countdown" | "playing" | "round-end" | "game-end";

interface Player { sessionId: string; username: string; isHost: boolean; }
interface Guess { word: string; feedback: LetterFeedback[]; }
export default function MultiplayerWordlePage() {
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
  const [countdown, setCountdown] = useState(3);
  const [round, setRound] = useState(1);
  const [totalRounds, setTotalRounds] = useState(3);
  const [timeLeft, setTimeLeft] = useState(300);
  const [wordLength, setWordLength] = useState(WORD_LENGTH_DEFAULT);

  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [pendingWord, setPendingWord] = useState<string | null>(null);
  const [currentGuess, setCurrentGuess] = useState("");
  const [shake, setShake] = useState(false);
  const [toast, setToast] = useState("");
  const [solved, setSolved] = useState(false);

  const [votes,setVotes]=useState<string[]>([])
  const [recap,setRecap]=useState<Recap|null>(null)
  const [error,setError]=useState("")
  const [scores,setScores]=useState<Standing[]>([])
  const [opponents, setOpponents] = useState<
    Record<string, { username: string; guessCount: number; solved: boolean; feedbacks: LetterFeedback[][] }>
  >({});

  const [messages, setMessages] = useState<Array<{ username: string; text: string; timestamp: number }>>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatOpen, setChatOpen] = useState(false);

  const socketRef = useRef<ReturnType<typeof connectSocket> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string, ms = 1500) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), ms);
  }, []);

  useEffect(() => {
    if (!session) router.push("/");
  }, [session, router]);

  useEffect(() => {
    if (!session) return;
    const socket = connectSocket();
    socketRef.current = socket;

    const leave = bindMatch(socket, {
      game:"wordle",route,status:setConnection,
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
      setPlayers((prev) => [...prev.filter((p) => p.sessionId !== player.sessionId), player]);
      sfx.join();
    });
    socket.on("lobby:player-left", ({ sessionId: sid }) => {
      setOpponents(prev=>{const next={...prev};delete next[sid];return next})
      setPlayers((prev) => prev.filter((p) => p.sessionId !== sid));
    });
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

    socket.on("wordle:round-start", ({ round: r, totalRounds: tr, timeLimit, wordLength: wl, standings=[], self }) => {
      setPhase("playing");sfx.go();setScores(standings);
      setRound(r);
      setTotalRounds(tr);
      setTimeLeft(timeLimit);
      if (wl) setWordLength(wl);
      setGuesses(self?.guesses??[]);
      setPendingWord(null);
      setCurrentGuess("");
      setSolved(self?.solved??false);
      setOpponents(Object.fromEntries((standings as Standing[]).filter(p=>p.sessionId!==session.sessionId).map(p=>[p.sessionId,{username:p.username,guessCount:0,solved:false,feedbacks:[]}])))
      clock(timeLimit)
    })
    socket.on("wordle:scores",data=>setScores(data.standings))

    socket.on("wordle:guess-result", ({ word, feedback }: { word: string; feedback: LetterFeedback[]; attempt: number }) => {
      setGuesses((prev) => {
        const existing = prev.find((g) => g.word === word && g.feedback.length === 0);
        if (existing) return prev.map((g) => (g === existing ? { word, feedback } : g));
        return [...prev, { word, feedback }];
      });
      setPendingWord(null);
      sfx.flip();
    });

    socket.on("wordle:opponent-guess", ({ sessionId: sid, username: uname, attempt, feedback }) => {
      setOpponents((prev) => {
        const opp = prev[sid] || { username: uname || "", guessCount: 0, solved: false, feedbacks: [] };
        return { ...prev, [sid]: { ...opp, username: uname || opp.username, guessCount: attempt, feedbacks: [...opp.feedbacks, feedback] } };
      });
    });

    socket.on("wordle:player-solved", ({ sessionId: sid, username: uname, attempt }) => {
      if (sid === session.sessionId) {
        setSolved(true);
        sfx.correct();
        const msgs = ["Genius!", "Magnificent!", "Impressive!", "Splendid!", "Great!", "Phew!"];
        showToast(msgs[attempt - 1] ?? "Solved!", 2000);return;
      } else {
        showToast(`${uname} solved in ${attempt}`, 2000);
      }
      setOpponents((prev) => {
        const opp = prev[sid] || { username: uname, guessCount: attempt, solved: false, feedbacks: [] };
        return { ...prev, [sid]: { ...opp, username: uname, solved: true } };
      });
    });

    socket.on("wordle:round-end",(data:Recap)=>{
      if(timerRef.current)clearInterval(timerRef.current)
      setToast("");setRecap(data);setPhase(data.nextRoundIn?"round-end":"game-end")
      setChatOpen(false)
    })
    socket.on("wordle:game-end",({interrupted})=>{
      if(!interrupted)return
      if(timerRef.current)clearInterval(timerRef.current)
      setRecap({interrupted:true,standings:[],word:"",nextRoundIn:0});setPhase("game-end")
    })
    socket.on("wordle:hint", ({ suggestions, reasoning, penalty }) => {
      const hint = suggestions[0] ?? reasoning;
      showToast(`${hint} ${penalty > 0 ? `(-${penalty}pts)` : "(free)"}`, 3000);
    });
    socket.on("wordle:error", ({ message }) => { showToast(message, 2000); sfx.fail(); setPendingWord(null); setGuesses((prev) => prev.filter((g) => g.feedback.length > 0)); });
    socket.on("chat:message", (msg) => { setMessages((prev) => [...prev.slice(-49), msg]); sfx.send(); });

    return () => {
      leave();
      socket.removeAllListeners();
      if (timerRef.current) clearInterval(timerRef.current);
      disconnectSocket();
    };
  }, [route, session, showToast]);

  const isHost = players.find((p) => p.sessionId === session?.sessionId)?.isHost ?? false;
  const startGame = () => { socketRef.current?.emit("lobby:start-game", { roomId }); sfx.click(); };

  const submitGuess = useCallback(() => {
    if (solved || pendingWord) return;
    if (currentGuess.length !== wordLength) return showToast("Enter five letters");
    if (guesses.length >= MAX_ATTEMPTS) return;
    if (guesses.some(g => g.word === currentGuess)) return showToast("Already tried that word");
    if (!isValidWord(currentGuess)) {
      setShake(true); showToast("Not in word list"); sfx.fail();
      setTimeout(() => setShake(false), 500);
      return;
    }
    socketRef.current?.emit("wordle:guess", { roomId, word: currentGuess });
    setPendingWord(currentGuess);
    setGuesses((prev) => [...prev, { word: currentGuess, feedback: [] }]);
    setCurrentGuess("");
  }, [currentGuess, guesses, roomId, solved, pendingWord, showToast, wordLength]);

  const handleKey = useCallback(
    (key: string) => {
      if (phase !== "playing" || guesses.length>=MAX_ATTEMPTS || solved || pendingWord) return;
      if (key === "enter") { submitGuess(); }
      else if (key === "\u232B" || key === "backspace") { setCurrentGuess((prev) => prev.slice(0, -1)); sfx.click(); }
      else if (/^[a-z]$/i.test(key) && currentGuess.length < wordLength) { setCurrentGuess((prev) => prev + key.toLowerCase()); sfx.pop(); }
    },
    [phase, solved, pendingWord, currentGuess, submitGuess, wordLength],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if(document.querySelector("dialog[open]"))return; const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Enter") { if (tag === "BUTTON" || tag === "A") return; e.preventDefault(); handleKey("enter"); }
      else if (e.key === "Backspace") handleKey("backspace");
      else if (/^[a-z]$/i.test(e.key)) handleKey(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleKey]);

  const letterStates = getKeyboardState(guesses.filter((g) => g.feedback.length > 0));
  const sendChat = () => {
    const trimmed = chatInput.trim();
    if (!trimmed || !socketRef.current) return;
    socketRef.current.emit("chat:message", { roomId, text: trimmed });
    setChatInput("");
  };
  const formatTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;

  if (!session) return null;
  const match={game:"wordle" as const,players,id:session.sessionId,votes,vote:()=>socketRef.current?.emit("lobby:vote",{roomId,ready:!votes.includes(session.sessionId)})}


  return (
    <div className="min-h-screen flex flex-col relative gameSheet">

      {connection && phase!=="lobby" && <div className="reconnectShade" role="status"><strong>{connection}</strong><Link href="/games/wordle">Leave game</Link></div>}
      {/* Header */}
      <header className="relative z-10 w-full flex items-center justify-between px-4 sm:px-6 py-3 border-b" style={{ borderColor: "var(--border-subtle)" }}>
        <div className="navTools"><Link href="/games/wordle" className="flex items-center gap-1.5 hover:opacity-80 transition-opacity" onClick={() => sfx.click()}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
          <span className="text-sm font-bold" style={{ color: "var(--text-muted)" }}>{phase==="lobby"&&route==="quick"&&!error?"Cancel":"Leave"}</span>
        </Link><Settings/></div>
        <div className="text-center">
          <div className="flex items-center gap-2 justify-center">
            <div className="w-6 h-6 rounded-md flex items-center justify-center text-xs font-black"
              style={{ background: "rgba(78,205,196,0.15)", color: "var(--accent-primary)" }}>W</div>
            <span className="text-base font-extrabold" style={{ color: "var(--text-primary)" }}>Wordle</span>
          </div>
          {phase === "playing" && (
            <span className="text-[11px] font-bold tabular-nums"
              style={{ color: timeLeft <= 30 ? "var(--accent-error)" : "var(--text-muted)" }}>
              Round {round}/{totalRounds} · <b className="matchClock">{formatTime(timeLeft)}</b>
            </span>
          )}
        </div>
        {phase==="playing" ? <button onClick={() => { setChatOpen(!chatOpen); sfx.click(); }}
          className="btn-game text-xs px-3 py-1.5 rounded-xl font-bold cursor-pointer"
          style={{ background: chatOpen ? "var(--bg-elevated)" : "var(--bg-tertiary)", color: "var(--text-secondary)" }}>
          Chat
          {messages.length > 0 && (
            <span className="ml-1 text-[10px] font-black" style={{ color: "var(--accent-warm)" }}>{messages.length}</span>
          )}
        </button> : <span className="w-24" aria-hidden="true"/>}
      </header>

      {/* Toast */}
      <div className="relative z-50 w-full flex justify-center">
        <AnimatePresence>
          {toast && (
            <motion.div initial={{ opacity: 0, y: -20, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -20, scale: 0.9 }}
              className="absolute top-4 px-5 py-2.5 rounded-2xl text-sm font-bold z-50"
              style={{ background: "var(--text-primary)", color: "var(--bg-primary)", boxShadow: "0 8px 32px rgba(0,0,0,0.4)" }}>
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="relative z-10 flex-1 flex">
        <div className="soloArea flex-1 flex flex-col items-center justify-center gap-3 px-2 py-3 min-w-0">
          {phase==="lobby"&&<MatchLobby {...match} connection={connection} error={error} code={roomCode} privateRoom={route!=="quick"&&visibility==="private"} host={isHost} start={startGame} seconds={autoStartSeconds}/>}
        {phase==="countdown"&&<div className="m-auto text-center"><p className="font-bold">Get ready</p><strong key={countdown} className="block text-7xl font-black text-emerald-700" style={{animation:"popScore .45s ease-out"}}>{countdown}</strong></div>}
        {phase === "playing" && (
            <>
              {Object.keys(opponents).length > 0 && (
                <div className="lg:hidden w-full max-w-sm overflow-x-auto pb-1">
                  <div className="flex gap-2 min-w-max">
                    {Object.entries(opponents).map(([sid, opp]) => (
                      <div key={sid}
                        className="px-3 py-2 rounded-2xl"
                        style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}>
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold" style={{ color: "var(--text-primary)" }}>{opp.username || "Player"} · {scores.find(p=>p.sessionId===sid)?.totalScore??0}</span>
                          <span className="font-bold" style={{ color: opp.solved ? "var(--accent-primary)" : "var(--text-muted)" }}>
                            {opp.solved ? "Solved" : `${opp.guessCount}/${MAX_ATTEMPTS}`}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="navTools"><span className="livePoints" key={scores.find(p=>p.sessionId===session.sessionId)?.totalScore}>You · {scores.find(p=>p.sessionId===session.sessionId)?.totalScore??0} pts</span><Guide /></div>
              {!solved&&guesses.length===MAX_ATTEMPTS&&!pendingWord&&<strong>Out of guesses · Waiting for others</strong>}
              <WordleBoard guesses={guesses} currentGuess={currentGuess} maxAttempts={MAX_ATTEMPTS} wordLength={wordLength} shake={shake} />
              {solved && (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm font-bold"
                  style={{ color: "var(--accent-primary)" }}>
                  Solved — waiting for others
                </motion.p>
              )}
              <Keyboard letterStates={letterStates} onKey={handleKey} disabled={guesses.length>=MAX_ATTEMPTS || solved || !!pendingWord} />
            </>
          )}

          {(phase==="round-end"||phase==="game-end")&&recap&&<MatchResults {...match} recap={recap} round={round} total={totalRounds}/>}
        </div>

        {/* Opponents sidebar */}
        {phase === "playing" && Object.keys(opponents).length > 0 && (
          <aside className="hidden lg:flex flex-col gap-3 p-4 w-52 border-l" style={{ borderColor: "var(--border-subtle)" }}>
            <h3 className="text-[10px] font-black uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Opponents</h3>
            {Object.entries(opponents).map(([sid, opp]) => (
              <div key={sid} className="flex flex-col gap-1.5 p-2 rounded-xl" style={{ background: "var(--bg-card)" }}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold" style={{ color: "var(--text-primary)" }}>{opp.username || "Player"} · {scores.find(p=>p.sessionId===sid)?.totalScore??0}</span>
                  <span className="font-bold" style={{ color: opp.solved ? "var(--accent-primary)" : "var(--text-muted)" }}>
                    {opp.solved ? "Solved" : `${opp.guessCount}/${MAX_ATTEMPTS}`}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  {opp.feedbacks.map((fb, i) => (
                    <div key={i} className="flex gap-0.5">
                      {fb.map((f, j) => (
                        <div key={j} className="w-3 h-3 rounded-sm"
                          style={{ background: f === "correct" ? "var(--wordle-correct)" : f === "present" ? "var(--wordle-present)" : "var(--wordle-absent)" }} />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </aside>
        )}

        {/* Chat panel — sidebar on desktop, bottom sheet on mobile */}
        {phase==="playing" && chatOpen && (
          <aside className="hidden lg:flex flex-col w-64 border-l" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-secondary)" }}>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {messages.length === 0 && (
                <p className="text-xs text-center pt-8 font-medium" style={{ color: "var(--text-muted)" }}>No messages yet</p>
              )}
              {messages.map((msg, i) => (
                <div key={i} className="text-xs">
                  <span className="font-bold" style={{ color: "var(--accent-warm)" }}>{msg.username}: </span>
                  <span style={{ color: "var(--text-secondary)" }}>{msg.text}</span>
                </div>
              ))}
            </div>
            <div className="flex gap-1.5 p-2.5 border-t" style={{ borderColor: "var(--border-default)" }}>
              <input value={chatInput} onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendChat()}
                maxLength={200} placeholder="Type..."
                className="flex-1 min-w-0 px-3 py-2 rounded-xl text-xs font-medium outline-none"
                style={{ background: "var(--bg-tertiary)", color: "var(--text-primary)" }} />
              <button onClick={sendChat}
                className="btn-game px-3 py-2 rounded-xl text-xs font-bold cursor-pointer"
                style={{ background: "var(--accent-primary)", color: "var(--bg-primary)" }}>
                Send
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* Mobile chat bottom sheet */}
      <AnimatePresence>
        {phase==="playing" && chatOpen && (
          <>
            <motion.div className="lg:hidden fixed inset-0 z-40" style={{ background: "rgba(0,0,0,0.5)" }}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setChatOpen(false)} />
            <motion.div
              className="lg:hidden fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-3xl"
              style={{ background: "var(--bg-secondary)", maxHeight: "65dvh", border: "1px solid var(--border-subtle)" }}
              initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
            >
              <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b shrink-0" style={{ borderColor: "var(--border-subtle)" }}>
                <p className="text-sm font-extrabold" style={{ color: "var(--text-primary)" }}>Chat</p>
                <button onClick={() => setChatOpen(false)}
                  className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
                  aria-label="Close chat" style={{ background: "var(--bg-tertiary)", color: "var(--text-muted)" }}><Icon name="close" size={18}/></button>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {messages.length === 0 && (
                  <p className="text-xs text-center pt-4 font-medium" style={{ color: "var(--text-muted)" }}>No messages yet</p>
                )}
                {messages.map((msg, i) => (
                  <div key={i} className="text-sm">
                    <span className="font-bold" style={{ color: "var(--accent-warm)" }}>{msg.username}: </span>
                    <span style={{ color: "var(--text-secondary)" }}>{msg.text}</span>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 p-3 border-t shrink-0" style={{ borderColor: "var(--border-default)" }}>
                <input value={chatInput} onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && sendChat()}
                  maxLength={200} placeholder="Say something..."
                  className="flex-1 h-11 px-4 rounded-xl text-sm font-medium outline-none"
                  style={{ background: "var(--bg-tertiary)", color: "var(--text-primary)" }} autoFocus />
                <button onClick={sendChat}
                  className="btn-game h-11 px-4 rounded-xl text-sm font-bold cursor-pointer"
                  style={{ background: "var(--accent-primary)", color: "var(--bg-primary)" }}>Send</button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>


    </div>
  );
}
