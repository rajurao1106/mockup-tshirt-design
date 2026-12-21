"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { schoolApi } from "@/lib/idcardClient";
import type { PublicOrder } from "@/lib/idcardTypes";

const IdCardEditor = dynamic(() => import("./IdCardEditor"), { ssr: false });
const shell = "grid min-h-screen place-items-center bg-[#090a14] p-6 text-center text-sm text-[#9699af]";

// School ka link (/s/<token>): student details, logo, signature + student ko bhejne ka link
export default function SchoolPortal({ token }: { token: string }) {
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    let cancelled = false;
    schoolApi(token).load()
      .then((d) => !cancelled && setOrder(d.order))
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : "Could not open this link."));
    return () => { cancelled = true; };
  }, [token]);

  const makeLink = async () => {
    setLinkBusy(true);
    setNote("");
    try {
      const { path } = await schoolApi(token).studentLink();
      const full = `${window.location.origin}${path}`;
      setLink(full);
      try { await navigator.clipboard.writeText(full); setNote("Link copy ho gaya."); } catch { setNote("Link neeche hai, copy kar lein."); }
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Link nahi ban saka.");
    } finally {
      setLinkBusy(false);
    }
  };

  const whatsapp = link ? `https://wa.me/?text=${encodeURIComponent(`Apna ID card yahan bharein: ${link}`)}` : "";

  if (error) return <div className={shell}><p className="max-w-sm text-base text-red-200">{error}</p></div>;
  if (!order) return <div className={shell}>Loading…</div>;
  return (
    <>
      <IdCardEditor onBack={() => undefined} school={{ token, initial: order }} />
      <div className="fixed bottom-4 right-4 z-50 w-[min(92vw,320px)] rounded-2xl border border-white/10 bg-[#14152a] p-3 text-sm text-[#e4e3f3] shadow-2xl">
        <button
          type="button"
          onClick={makeLink}
          disabled={linkBusy}
          className="w-full rounded-xl bg-violet-600 px-4 py-2.5 font-semibold text-white disabled:opacity-60"
        >
          {linkBusy ? "Link ban raha hai…" : "Students ko link bhejein"}
        </button>
        {link && (
          <div className="mt-3 space-y-2">
            <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-lg bg-black/30 px-2 py-1.5 text-xs" />
            <div className="flex gap-2">
              <button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => setNote("Link copy ho gaya."))} className="flex-1 rounded-lg bg-white/10 px-3 py-1.5">Copy</button>
              <a href={whatsapp} target="_blank" rel="noreferrer" className="flex-1 rounded-lg bg-green-600 px-3 py-1.5 text-center font-medium text-white">WhatsApp</a>
            </div>
          </div>
        )}
        {note && <p className="mt-2 text-xs text-[#9699af]">{note}</p>}
      </div>
    </>
  );
}