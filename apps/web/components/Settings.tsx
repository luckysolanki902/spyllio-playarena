"use client";
import Icon from "@/components/Icon";
import { createContext, useContext, useState, useRef, useEffect } from "react";
import { MotionConfig } from "framer-motion";
import { defaults, configure, unlock, visibility, sfx } from "@/lib/sounds";

const Open = createContext(() => {});
export function Preferences({ children }: { children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [prefs, set] = useState(defaults);
  function update(value: typeof defaults) {
    set(value);
    configure(value);
  }
  useEffect(() => {
    try {
      update({
        ...defaults,
        ...JSON.parse(localStorage.getItem("ghost.audio") || "{}"),
      });
    } catch {}
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  return (
    <MotionConfig reducedMotion={prefs.reduce ? "always" : "user"}>
      <Open.Provider value={() => dialog.current?.showModal()}>
        {children}
      </Open.Provider>
      <dialog
        ref={dialog}
        className="preferences"
        aria-label="Settings"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="slip">
          <div className="line">
            <h2>Settings</h2>
            <button
              aria-label="Close settings"
              onClick={() => dialog.current?.close()}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          {(["effects", "music"] as const).map((key) => (
            <label key={key}>
              <span className="line">
                {key === "effects" ? "Sound effects" : "Music"}
                <b>{prefs[key] || "Off"}</b>
              </span>
              <input
                type="range"
                min="0"
                max="100"
                value={prefs[key]}
                onChange={(e) =>
                  update({ ...prefs, [key]: Number(e.target.value) })
                }
                onPointerUp={() => key === "effects" && sfx.join()}
              />
            </label>
          ))}
          <label className="line">
            Reduce motion
            <input
              type="checkbox"
              checked={prefs.reduce}
              onChange={(e) => update({ ...prefs, reduce: e.target.checked })}
            />
          </label>
          <button
            className="inkBtn"
            onClick={() => {
              update({ ...prefs, music: 0, effects: 0 });
            }}
          >
            Mute all
          </button>
          <small>Saved on this device · Live games keep running</small>
        </div>
      </dialog>
    </MotionConfig>
  );
}
export default function Settings() {
  const open = useContext(Open);
  return (
    <button
      className="settingsKey"
      aria-label="Settings"
      title="Settings"
      onClick={open}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <path d="M3 7h3m6 0h9M3 17h9m6 0h3" />
        <circle cx="9" cy="7" r="3" />
        <circle cx="15" cy="17" r="3" />
      </svg>
    </button>
  );
}
