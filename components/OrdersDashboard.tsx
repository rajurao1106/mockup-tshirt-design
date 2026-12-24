"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Copy, Download, FileSpreadsheet, Loader2, RefreshCw } from "lucide-react";
import * as XLSX from "xlsx";
import { fetchOrder, fetchOrders, updateStatus } from "@/lib/idcardClient";
import { STATUSES, STATUS_LABEL, type OrderStatus, type OrderSummary, type OrderWithStudents } from "@/lib/idcardTypes";

const BADGE: Record<OrderStatus, string> = {
  awaiting: "bg-slate-100 text-slate-700",
  submitted: "bg-amber-100 text-amber-800",
  printing: "bg-blue-100 text-blue-800",
  delivered: "bg-emerald-100 text-emerald-800",
};
const when = (t: number) => new Date(t).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

// Printer ka dashboard: orders, student details, PDF print, status update (Printing -> Delivered)
export default function OrdersDashboard() {
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [role, setRole] = useState<"admin" | "demo">("demo");
  const [error, setError] = useState("");
  const [open, setOpen] = useState<OrderWithStudents | null>(null);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<{ id: string; url: string } | null>(null);

  // wahi card jo PDF mein chhapega
  const showCard = async (order: OrderWithStudents, id: string) => {
    try {
      const { buildOrderPdf } = await import("./IdCardEditor");
      await buildOrderPdf(order, [id], (url) => setPreview({ id, url }));
    } catch { setError("Couldn't create the preview."); }
  };

  const load = useCallback(async () => {
    try {
      const d = await fetchOrders();
      setOrders(d.orders);
      setRole(d.role);
      setError("");
    } catch (e) {
      setError(msg(e));
      setOrders([]);
    }
  }, []);
  useEffect(() => {
    let cancelled = false;
    fetchOrders()
      .then((d) => { if (!cancelled) { setOrders(d.orders); setRole(d.role); } })
      .catch((e: unknown) => { if (!cancelled) { setError(msg(e)); setOrders([]); } });
    return () => { cancelled = true; };
  }, []);

  const show = async (id: string) => {
    setBusy(id); setNote(""); setPreview(null);
    try {
      const { order } = await fetchOrder(id);
      setOpen(order); setError("");
      if (order.students.length) void showCard(order, order.students[0].id);
    } catch (e) { setError(msg(e)); } finally { setBusy(""); }
  };

  // notification se aaye (/orders?open=<id>) to wahi order khulta hai
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("open");
    if (id) void Promise.resolve().then(() => show(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setStatus = async (status: OrderStatus) => {
    if (!open) return;
    setBusy("status");
    try {
      await updateStatus(open.id, status);
      setOpen({ ...open, status });
      void load();
    } catch (e) { setError(msg(e)); } finally { setBusy(""); }
  };

  const pdf = async () => {
    if (!open) return;
    setBusy("pdf"); setNote("");
    try {
      const { buildOrderPdf } = await import("./IdCardEditor");
      const missing = await buildOrderPdf(open);
      setNote(`PDF ready (${open.students.length} cards).${missing ? ` ${missing} cards have no photo.` : ""}`);
    } catch (e) { setError(msg(e)); } finally { setBusy(""); }
  };

  // built-in columns (jinme data ho) + template ke saare input fields
  type Row = OrderWithStudents["students"][number];
  const fields = open?.template.fields ?? [];
  const builtIn: { title: string; value: (s: Row) => string }[] = [
    { title: "Name", value: (s) => s.name }, { title: "Class", value: (s) => s.className },
    { title: "Father Name", value: (s) => s.father }, { title: "Mother Name", value: (s) => s.mother },
    { title: "DOB", value: (s) => s.dob }, { title: "Mobile", value: (s) => s.mobile }, { title: "Address", value: (s) => s.address },
  ];
  const columns = [
    ...builtIn.filter((c, i) => i === 0 || open?.students.some((s) => c.value(s))),
    ...fields.filter((f) => f.input?.kind !== "photo").map((f) => ({
      title: f.input!.label,
      value: (s: Row) => (f.input!.scope === "school" ? open?.common.custom?.[f.id] : s.custom?.[f.id]) ?? "",
    })),
  ];
  const photoOf = (s: Row) => s.photoUrl ?? fields.filter((f) => f.input?.kind === "photo" && f.input.scope !== "school").map((f) => s.custom?.[f.id]).find(Boolean) ?? "";

  const excel = () => {
    if (!open) return;
    const link = (v: string) => (v.startsWith("/") ? `${window.location.origin}${v}` : v);
    const rows = [
      [...columns.map((c) => c.title), "Photo"],
      ...open.students.map((s) => [...columns.map((c) => link(c.value(s))), link(photoOf(s))]),
    ];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Students");
    XLSX.writeFile(book, `${open.label.replace(/[^\w-]+/g, "_") || "students"}.xlsx`);
  };

  const copyLink = async (id: string) => {
    try { await navigator.clipboard.writeText(`${window.location.origin}/s/${id}`); setNote("School link copied."); } catch { setError("Couldn't copy."); }
  };

  return (
    <div className="min-h-screen bg-[#f8faff] text-[#0b1f4d]">
      <header className="border-b border-[#e3e9f7] bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
          <Link href="/" className="text-2xl font-extrabold tracking-tight">Solvit<span className="text-[#ff7a00]">Up</span> <span className="text-sm font-semibold text-[#5b6b94]">· ID card orders</span></Link>
          <button type="button" onClick={() => void load()} className="flex items-center gap-2 rounded-full border border-[#d9e2f7] px-4 py-2 text-sm font-semibold"><RefreshCw className="size-4" /> Refresh</button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error} {error.includes("log in") && <a href="/admin" className="font-semibold underline">Admin login</a>}</p>}
        {note && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{note}</p>}

        {open ? (
          <section>
            <button type="button" onClick={() => setOpen(null)} className="mb-4 flex items-center gap-2 text-sm font-semibold text-[#0a63e0]"><ArrowLeft className="size-4" /> All orders</button>
            <div className="rounded-3xl border border-[#e3e9f7] bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-extrabold">{open.label}</h1>
                  <p className="text-sm text-[#5b6b94]">{open.students.length} students · created {when(open.createdAt)}{open.submittedAt ? ` · submitted ${when(open.submittedAt)}` : ""}</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${BADGE[open.status]}`}>{STATUS_LABEL[open.status]}</span>
              </div>
              {open.editedAfterSubmitAt && (
                <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">Changed after submit ({when(open.editedAfterSubmitAt)}). Create the PDF again.</p>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => void pdf()} disabled={!open.students.length || busy === "pdf"} className="flex items-center gap-2 rounded-full bg-[#0a63e0] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                  {busy === "pdf" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Print PDF
                </button>
                <button type="button" onClick={excel} disabled={!open.students.length} className="flex items-center gap-2 rounded-full border border-[#d9e2f7] px-5 py-2.5 text-sm font-semibold disabled:opacity-50"><FileSpreadsheet className="size-4" /> Excel</button>
                <button type="button" onClick={() => void copyLink(open.id)} className="flex items-center gap-2 rounded-full border border-[#d9e2f7] px-5 py-2.5 text-sm font-semibold"><Copy className="size-4" /> School link</button>
              </div>

              <div className="mt-5">
                <p className="mb-2 text-xs font-bold uppercase tracking-widest text-[#5b6b94]">Update status</p>
                <div className="flex flex-wrap gap-2">
                  {STATUSES.map((s) => (
                    <button key={s} type="button" disabled={busy === "status" || open.status === s || (open.status === "awaiting" && s !== "submitted" && !open.students.length)} onClick={() => void setStatus(s)}
                      className={`rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-60 ${open.status === s ? "border-[#0a63e0] bg-[#eef3ff] text-[#0a63e0]" : "border-[#d9e2f7]"}`}>
                      {s === "awaiting" ? "Reopen for school" : s === "submitted" ? "Submitted" : s === "printing" ? "Printing" : "Delivered"}
                    </button>
                  ))}
                </div>
              </div>

              {preview && (
                <figure className="mt-6">
                  <figcaption className="mb-2 text-xs font-bold uppercase tracking-widest text-[#5b6b94]">Print preview</figcaption>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preview.url} alt="Selected student's ID card" className="max-h-[420px] max-w-full rounded-xl border border-[#e3e9f7] shadow" />
                </figure>
              )}

              <div className="mt-6 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wider text-[#5b6b94]"><tr><th className="py-2 pr-3">Photo</th>{columns.map((c, i) => <th key={i} className="pr-4">{c.title}</th>)}</tr></thead>
                  <tbody>
                    {open.students.map((s) => (
                      <tr key={s.id} onClick={() => void showCard(open, s.id)} className={`cursor-pointer border-t border-[#eef2fb] hover:bg-[#f8faff] ${preview?.id === s.id ? "bg-[#eef3ff]" : ""}`}>
                        <td className="py-2 pr-3">{photoOf(s) ? <img src={photoOf(s)} alt="" className="size-10 rounded-lg object-cover" /> : <span className="grid size-10 place-items-center rounded-lg bg-[#f1f4fb] text-xs text-[#94a3c4]">—</span>}</td>
                        {columns.map((c, i) => <td key={i} className={`pr-4 ${i === 0 ? "font-semibold" : ""}`}>{c.value(s)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!open.students.length && <p className="py-8 text-center text-[#5b6b94]">No students added yet.</p>}
              </div>
            </div>
          </section>
        ) : (
          <section>
            <h1 className="text-2xl font-extrabold">ID card orders</h1>
            <p className="mt-1 text-sm text-[#5b6b94]">{role === "admin" ? "All orders" : "Your demo orders"}</p>
            {orders === null && <p className="py-16 text-center text-[#5b6b94]">Loading…</p>}
            {orders && !orders.length && !error && <p className="py-16 text-center text-[#5b6b94]">No orders yet.</p>}
            <ul className="mt-4 grid gap-3">
              {orders?.map((o) => (
                <li key={o.id}>
                  <button type="button" onClick={() => void show(o.id)} className="flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e3e9f7] bg-white p-4 text-left transition hover:border-[#0a63e0]">
                    <span><b className="block text-lg">{o.label}</b><span className="text-sm text-[#5b6b94]">{o.studentCount} students · {when(o.createdAt)}</span></span>
                    <span className="flex items-center gap-3">{busy === o.id && <Loader2 className="size-4 animate-spin" />}<span className={`rounded-full px-3 py-1 text-xs font-bold ${BADGE[o.status]}`}>{STATUS_LABEL[o.status]}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}