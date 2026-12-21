"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Clock } from "lucide-react";
import DemoModal from "./DemoModal";

// sessionStorage flag: number pehle use ho chuka tha, is browser mein view-only demo
export const VIEW_ONLY_KEY = "demo_view_only";

type State = { status: "loading" | "active" | "expired"; expiresAt?: number };

const Loading = () => <div className="grid min-h-screen place-items-center bg-[#090a14] text-sm text-[#9699af]">Loading…</div>;

// Demo khatam hone ke baad user mojooda products dekhta rahta hai (view-only).
// Kuch naya add karne ki koshish par "Your free demo has ended" message aata hai.
function useBlockAdds(enabled: boolean, onBlocked: () => void) {
  useEffect(() => {
    if (!enabled) return;
    const isFileTarget = (target: EventTarget | null) => {
      const el = target instanceof Element ? target : null;
      if (!el) return false;
      return Boolean(el.closest('input[type="file"]') || el.closest("label")?.querySelector('input[type="file"]'));
    };
    const block = (e: Event) => { e.preventDefault(); e.stopPropagation(); onBlocked(); };
    const onClick = (e: MouseEvent) => { if (isFileTarget(e.target)) block(e); };
    const onDrop = (e: DragEvent) => { if (e.dataTransfer?.files?.length) block(e); };
    const onDragOver = (e: DragEvent) => { if (e.dataTransfer?.types?.includes("Files")) e.preventDefault(); };
    const onPaste = (e: ClipboardEvent) => { if (e.clipboardData?.files?.length) block(e); };
    document.addEventListener("click", onClick, true);
    document.addEventListener("drop", onDrop, true);
    document.addEventListener("dragover", onDragOver, true);
    document.addEventListener("paste", onPaste, true);

    const originalFetch = window.fetch;
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const response = await originalFetch(...args);
      const input = args[0];
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (response.status === 401 && /\/api\/(tryon|idcard\/orders)/.test(url)) onBlocked();
      return response;
    };
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("drop", onDrop, true);
      document.removeEventListener("dragover", onDragOver, true);
      document.removeEventListener("paste", onPaste, true);
      window.fetch = originalFetch;
    };
  }, [enabled, onBlocked]);
}

function formatLeft(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${String(m).padStart(2, "0")}m`;
  const s = total % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// /mockups ke sabhi pages (products, category, editor) ko wrap karta hai: demo session check,
// countdown pill aur view-only mode. Demo shuru nahi hai to homepage par bhej deta hai.
export default function DemoShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const hidePill = (usePathname() ?? "").startsWith("/mockups/organization"); // ID card workspace par timer pill nahi dikhti
  const [session, setSession] = useState<State>({ status: "loading" });
  const [ended, setEnded] = useState(false);
  const [full, setFull] = useState(false); // full access domain: timer pill nahi
  const [now, setNow] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/demo/session", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error(`session ${r.status}`);
        return r.json();
      })
      .then((d: { status?: string; remainingMs?: number; full?: boolean }) => {
        if (cancelled) return;
        setFull(Boolean(d.full));
        if (d.status === "active" && typeof d.remainingMs === "number") {
          setSession({ status: "active", expiresAt: Date.now() + d.remainingMs });
          return;
        }
        let viewOnly = d.status === "expired";
        try { if (sessionStorage.getItem(VIEW_ONLY_KEY)) viewOnly = true; } catch {}
        if (viewOnly) setSession({ status: "expired" });
        else router.replace("/?try=1");
      })
      .catch(() => !cancelled && router.replace("/"));
    return () => { cancelled = true; };
  }, [router]);

  const active = session.status === "active";
  const expiresAt = session.expiresAt;

  // countdown; zero hote hi view-only mode
  useEffect(() => {
    if (!active) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (expiresAt !== undefined && t >= expiresAt) setSession({ status: "expired" });
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [active, expiresAt]);

  const viewOnly = session.status === "expired";
  const showEnded = useCallback(() => setEnded(true), []);
  const closeEnded = useCallback(() => setEnded(false), []);
  useBlockAdds(viewOnly, showEnded);

  if (session.status === "loading") return <Loading />;

  const left = active && expiresAt !== undefined && now ? expiresAt - now : 0;
  const low = left < 5 * 60 * 1000;
  return (
    <>
      {children}
      {!hidePill && !full && <div className={`fixed bottom-3 right-3 z-50 flex items-center gap-2 rounded-full py-1.5 pl-3 pr-1.5 text-xs font-semibold text-white shadow-lg ${low || viewOnly ? "bg-[#ff7a00]" : "bg-[#0b1f4d]"}`}>
        <Clock className="size-3.5" aria-hidden="true" />
        <span aria-live="off" className="tabular-nums">{viewOnly ? "Demo ended · view only" : `Demo · ${formatLeft(left)} left`}</span>
        <Link href="/" className="rounded-full bg-white/20 px-3 py-1 hover:bg-white/30">Website</Link>
      </div>}
      {ended && <DemoModal mode="used" onClose={closeEnded} onStarted={closeEnded} onUsed={closeEnded} />}
    </>
  );
}