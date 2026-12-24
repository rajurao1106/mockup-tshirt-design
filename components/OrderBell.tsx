"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { fetchOrders } from "@/lib/idcardClient";
import type { OrderSummary } from "@/lib/idcardTypes";

const SEEN = "seen-orders";
const keyOf = (o: OrderSummary) => `${o.id}:${o.submittedAt ?? 0}`;
const readSeen = (): string[] => {
  try { return JSON.parse(localStorage.getItem(SEEN) ?? "[]") as string[]; } catch { return []; }
};

// Sidebar ki notification bell: school ke submit kiye hue naye orders
export default function OrderBell() {
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [seen, setSeen] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = () => fetchOrders()
      .then((d) => {
        if (cancelled) return;
        setOrders(d.orders.filter((o) => o.status === "submitted").sort((a, b) => (b.submittedAt ?? 0) - (a.submittedAt ?? 0)));
        setSeen(readSeen());
        setFailed(false);
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 30000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);

  const unread = orders.filter((o) => !seen.includes(keyOf(o))).length;
  const markSeen = (o: OrderSummary) => {
    const next = [...new Set([...readSeen(), keyOf(o)])].slice(-500);
    try { localStorage.setItem(SEEN, JSON.stringify(next)); } catch { /* storage full */ }
    setSeen(next);
    setOpen(false);
  };

  return (
    <div className="w-full">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-[var(--soft)]">
        <Bell className="size-[18px]" aria-hidden="true" />
        <span className="flex-1 text-left">Notifications</span>
        {unread > 0 && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">{unread}</span>}
      </button>
      {open && (
        <ul className="mt-1 max-h-64 space-y-1 overflow-y-auto rounded-lg border border-[var(--line)] p-1">
          {orders.length === 0 && <li className="p-2 text-xs text-[var(--muted)]">{failed ? "Couldn't load orders. Check your login." : "No new orders."}</li>}
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/orders?open=${o.id}`} onClick={() => markSeen(o)} className={`block rounded-md p-2 text-xs hover:bg-[var(--soft)] ${seen.includes(keyOf(o)) ? "" : "bg-[var(--soft)] font-semibold"}`}>
                <span className="block truncate">{o.school || o.label}</span>
                <span className="block font-normal text-[var(--muted)]">{o.studentCount} students · {new Date(o.submittedAt ?? o.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}