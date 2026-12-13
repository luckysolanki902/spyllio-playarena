"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { NameDialog } from "@/components/Arcade";
import { useSessionStore } from "@/lib/store";
export default function GameGate({ children }: { children: React.ReactNode }) {
  const session = useSessionStore((s) => s.session);
  const [ready, setReady] = useState(false);
  const path = usePathname();
  const router = useRouter();
  useEffect(() => setReady(true), []);
  if (!ready)
    return (
      <div role="status" className="p-8 text-center">
        Opening game…
      </div>
    );
  if (!session && path !== "/games/wordle/solo")
    return (
      <NameDialog
        game={path.startsWith("/games/wordle") ? "wordle" : "scribble"}
        close={() => router.replace("/")}
        done={() => {}}
      />
    );
  return children;
}
