"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Building2 } from "lucide-react";
import { fetchOrders } from "@/lib/idcardClient";
import { STATUS_LABEL, type OrderSummary } from "@/lib/idcardTypes";
import type { Org } from "@/lib/orgStore";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const CARD = "rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4";

// orgs = is sector ke organizations; allOrgs = saare (taaki dusre sector ke orders "Other" mein na aayein)
export default function OrgOrders({ orgs, allOrgs }: { orgs: Org[]; allOrgs: Org[] }) {
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [error, setError] = useState("");
  const [selId, setSelId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchOrders()
      .then((d) => { if (!cancelled) setOrders(d.orders); })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : "Orders load nahi ho sake."); });
    return () => { cancelled = true; };
  }, []);

  if (error) return <p className="py-16 text-center text-red-400">{error}</p>;
  if (!orders) return <p className="py-16 text-center text-[var(--muted)]">Loading…</p>;

  const ordersOf = (name: string) => orders.filter((o) => same(o.school, name));
  const others = orders.filter((o) => !allOrgs.some((g) => same(g.name, o.school)));
  const groups = [
    ...orgs.map((g) => ({ id: g.id, name: g.name, list: ordersOf(g.name) })),
    ...(others.length ? [{ id: "other", name: "Other orders", list: others }] : []),
  ];
  const sel = groups.find((g) => g.id === selId);

  return (
    <section className="rounded-3xl border border-[var(--line)] bg-[var(--panel)] p-5" aria-label="Customer orders">
      <div className="mb-5 flex items-center gap-3">
        {sel && <button type="button" onClick={() => setSelId(null)} aria-label="Back" className="grid size-10 place-items-center rounded-full border border-[var(--line)]"><ArrowLeft className="size-5" /></button>}
        <h2 className="text-lg font-bold">{sel ? `${sel.name} (${sel.list.length} orders)` : "Customer orders"}</h2>
      </div>

      {sel ? (
        sel.list.length === 0 ? <p className="py-16 text-center text-[var(--muted)]">Abhi koi order nahi aaya.</p> : (
          <ul className="space-y-3">
            {sel.list.map((o) => (
              <li key={o.id} className={`${CARD} flex flex-wrap items-center justify-between gap-3`}>
                <div>
                  <b className="block">{o.label}</b>
                  <span className="text-sm text-[var(--muted)]">{o.studentCount} records · {new Date(o.createdAt).toLocaleDateString("en-IN")} · {STATUS_LABEL[o.status]}</span>
                </div>
                <a href="/orders" target="_blank" rel="noopener noreferrer" className="rounded-xl bg-[#0a63e0] px-4 py-2 text-sm font-semibold text-white">Orders page kholein</a>
              </li>
            ))}
          </ul>
        )
      ) : groups.length === 0 ? (
        <p className="py-16 text-center text-[var(--muted)]">Abhi koi organization nahi.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {groups.map((g) => (
            <li key={g.id}>
              <button type="button" onClick={() => setSelId(g.id)} className={`${CARD} flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 hover:border-[#0a63e0]`}>
                <Building2 className="size-7 text-[#2f7df4]" aria-hidden="true" />
                <b className="line-clamp-2 text-[15px]">{g.name}</b>
                <span className="text-sm text-[var(--muted)]">{g.list.length} orders</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}