"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Box, Check, Clock, Flag, IdCard, Layers, Lock, Medal, Menu, MessageCircle, Shirt, X } from "lucide-react";
import HomePage, { ITEMS, Art, type Item } from "./HomePage";
import DemoModal, { WHATSAPP, type DemoSession } from "./DemoModal";

type Kind = Item["kind"];
type SessionState = { status: "loading" | "none" | "active" | "expired"; name?: string; expiresAt?: number };

/* ------------------------------------------------------------ demo session */
// Demo khatam hone ke baad user mojooda products aur data dekhta rahta hai (view-only).
// Kuch naya add karne ki koshish par ("Your free demo has ended") message aata hai:
// file upload / drop / paste, aur server wale features (AI try-on, link banana) jo 401 dete hain.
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

const NAV = [
  { href: "#about", label: "About" },
  { href: "#products", label: "Products" },
  { href: "#contact", label: "Contact Us" },
];

const CATEGORY_META: { kind: Kind; title: string; text: string; Icon: typeof Shirt }[] = [
  { kind: "tshirt", title: "T-Shirts", text: "Round neck, polo, oversized, hoodie-style and more — see your print on real fabric folds.", Icon: Shirt },
  { kind: "idcard", title: "ID Cards", text: "Design front and back of employee, student and event cards in a 3D editor.", Icon: IdCard },
  { kind: "lanyard", title: "Lanyards", text: "Place logos and text along the ribbon and preview the full lanyard with card.", Icon: Medal },
  { kind: "flex", title: "Flags & Banners", text: "Mock up flags in different shapes before sending anything to print.", Icon: Flag },
];

/* -------------------------------------------------------------------- page */
export default function Landing() {
  const [session, setSession] = useState<SessionState>({ status: "loading" });
  const [modal, setModal] = useState<null | "form" | "used">(null);
  const [inApp, setInApp] = useState(false);
  const [menu, setMenu] = useState(false);
  const [now, setNow] = useState(0);

  // page khulte hi dekho ki is device par demo chal raha hai ya khatam ho chuka hai
  useEffect(() => {
    let cancelled = false;
    fetch("/api/demo/session", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { status: SessionState["status"]; name?: string; remainingMs?: number }) => {
        if (cancelled) return;
        setSession({ status: d.status, name: d.name, expiresAt: d.status === "active" && typeof d.remainingMs === "number" ? Date.now() + d.remainingMs : undefined });
      })
      .catch(() => !cancelled && setSession({ status: "none" }));
    return () => { cancelled = true; };
  }, []);

  const active = session.status === "active" && session.expiresAt !== undefined;
  const expiresAt = session.expiresAt;

  // countdown; zero hote hi view-only mode (koi popup nahi, data wahi rehta hai)
  useEffect(() => {
    if (!active) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (expiresAt !== undefined && t >= expiresAt) {
        setSession((s) => ({ ...s, status: "expired", expiresAt: undefined }));
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [active, expiresAt]);

  const tryDemo = useCallback(() => {
    setMenu(false);
    if (session.status === "active" || session.status === "expired") setInApp(true);
    else setModal("form");
  }, [session.status]);

  const onStarted = (s: DemoSession) => {
    setSession({ status: "active", name: s.name, expiresAt: s.expiresAt });
    setModal(null);
    setInApp(true);
  };
  // number pehle use ho chuka: seedha view-only demo, message tab aayega jab kuch add karne jaayein
  const onUsed = () => { setSession({ status: "expired" }); setModal(null); setInApp(true); };
  const closeModal = useCallback(() => setModal(null), []);
  const viewOnly = session.status === "expired";
  const showEnded = useCallback(() => setModal("used"), []);
  useBlockAdds(inApp && viewOnly, showEnded);

  const left = active && expiresAt !== undefined && now ? expiresAt - now : 0;

  /* ------------------------------ demo workspace: mockup products page ---- */
  if (inApp && (active || viewOnly)) {
    const low = left < 5 * 60 * 1000;
    return (
      <>
        <HomePage />
        <div className={`fixed bottom-3 right-3 z-50 flex items-center gap-2 rounded-full py-1.5 pl-3 pr-1.5 text-xs font-semibold text-white shadow-lg ${low || viewOnly ? "bg-[#ff7a00]" : "bg-[#0b1f4d]"}`}>
          <Clock className="size-3.5" aria-hidden="true" />
          <span aria-live="off" className="tabular-nums">{viewOnly ? "Demo ended · view only" : `Demo · ${formatLeft(left)} left`}</span>
          <button type="button" onClick={() => setInApp(false)} className="rounded-full bg-white/20 px-3 py-1 hover:bg-white/30">Website</button>
        </div>
        {modal && <DemoModal mode={modal} onClose={closeModal} onStarted={onStarted} onUsed={onUsed} />}
      </>
    );
  }

  const demoLabel = active ? "Open Demo" : viewOnly ? "View Demo" : "Try Demo";

  return (
    <div className="min-h-screen bg-[#f8faff] font-sans text-[#0b1f4d]">
      {/* ---------------------------------------------------------- navbar */}
      <header className="sticky top-0 z-40 border-b border-[#e3e9f7] bg-white/85 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <a href="#top" className="text-2xl font-extrabold tracking-tight sm:text-3xl">Solvit<span className="text-[#ff7a00]">Up</span></a>
          <nav aria-label="Main" className="hidden items-center gap-8 font-medium text-[#34457a] md:flex">
            {NAV.map((l) => <a key={l.href} href={l.href} className="transition hover:text-[#0a63e0]">{l.label}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            <button type="button" onClick={tryDemo} className="inline-flex h-10 items-center gap-2 rounded-full bg-[#0a63e0] px-5 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(10,99,224,0.35)] transition hover:bg-[#0852bd] sm:h-11">
              {demoLabel} <ArrowRight className="size-4" aria-hidden="true" />
            </button>
            <button type="button" aria-label={menu ? "Close menu" : "Open menu"} aria-expanded={menu} onClick={() => setMenu(!menu)} className="grid size-10 place-items-center rounded-full border border-[#e3e9f7] bg-white md:hidden">
              {menu ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>
        {menu && (
          <nav aria-label="Mobile" className="border-t border-[#e3e9f7] bg-white px-4 py-2 md:hidden">
            {NAV.map((l) => <a key={l.href} href={l.href} onClick={() => setMenu(false)} className="block rounded-xl px-3 py-3 font-medium text-[#34457a] hover:bg-[#eef3ff]">{l.label}</a>)}
          </nav>
        )}
      </header>

      <main id="top">
        <Hero onTry={tryDemo} active={active} viewOnly={viewOnly} />
        <About />
        <Products onTry={tryDemo} />
        <Contact />
      </main>

      <Footer />
      {modal && <DemoModal mode={modal} onClose={closeModal} onStarted={onStarted} onUsed={onUsed} />}
    </div>
  );
}

/* -------------------------------------------------------------------- hero */
function Hero({ onTry, active, viewOnly }: { onTry: () => void; active: boolean; viewOnly: boolean }) {
  const tiles = useMemo(() => {
    const pick = (f: (i: Item) => boolean) => ITEMS.find(f);
    return [pick((i) => i.key === "tshirt-round-neck") ?? pick((i) => i.kind === "tshirt"), pick((i) => i.kind === "idcard"), pick((i) => i.kind === "lanyard"), pick((i) => i.kind === "flex")]
      .filter((i): i is Item => Boolean(i));
  }, []);

  return (
    <section className="relative overflow-hidden bg-[radial-gradient(ellipse_at_top_right,#dbe8ff_0%,#f8faff_55%)]">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:py-24">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-[#cfdcfb] bg-white px-4 py-1.5 text-sm font-semibold text-[#0a63e0]">
            <span className="size-2 rounded-full bg-[#16a34a]" /> Free 2-day live demo
          </span>
          <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
            See your design on the product <span className="text-[#0a63e0]">before you print it.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#4a5a86]">
            Create realistic 3D mockups of T-shirts, ID cards, lanyards and flags. Upload your artwork, pick a template and preview the result in seconds.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" onClick={onTry} className="inline-flex h-14 items-center gap-2 rounded-full bg-[#0a63e0] px-7 py-3.5 font-semibold text-white shadow-[0_10px_28px_rgba(10,99,224,0.38)] transition hover:bg-[#0852bd]">
              {active ? "Open Demo" : viewOnly ? "View Demo" : "Try Free Demo"} <ArrowRight className="size-5" aria-hidden="true" />
            </button>
            <a href="#products" className="inline-flex items-center rounded-full border border-[#cfdcfb] bg-white px-7 py-3.5 font-semibold text-[#0b1f4d] transition hover:border-[#0a63e0]">Explore products</a>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-[#4a5a86]">
            {["No payment needed", "Works on phone & desktop", "Your designs stay on your device"].map((t) => (
              <li key={t} className="flex items-center gap-2"><Check className="size-4 text-[#16a34a]" aria-hidden="true" /> {t}</li>
            ))}
          </ul>
        </div>

        <div className="relative mx-auto grid w-full max-w-md grid-cols-2 gap-4 sm:max-w-lg" aria-hidden="true">
          {tiles.map((item, i) => (
            <div key={item.key} className={`grid aspect-square place-items-center rounded-[2rem] border border-[#e3e9f7] bg-white shadow-[0_18px_46px_rgba(37,99,235,0.13)] ${i % 2 ? "translate-y-6" : ""}`}>
              <Art item={item} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------- about */
function About() {
  const features = [
    { Icon: Box, title: "Live 3D preview", text: "Rotate and inspect every product from every side, exactly as the print will sit." },
    { Icon: Layers, title: "Your artwork, your way", text: "Upload logos or images, drag, resize and position them — or start from ready-made templates." },
    { Icon: Lock, title: "Private to your device", text: "Whatever you add in the demo is saved only in your own browser. Nobody else ever sees it." },
  ];
  const steps = ["Click Try Demo and enter your name and mobile number", "Your 2-day demo session starts instantly", "Use every mockup product and add your own images"];

  return (
    <section id="about" className="scroll-mt-16 bg-white py-16 lg:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <p className="text-sm font-bold uppercase tracking-widest text-[#ff7a00]">About us</p>
        <h2 className="mt-3 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">Mockups that look real — built for print shops, brands and teams.</h2>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[#4a5a86]">
          SolvItUp helps you show customers the final product before anything is printed. Fewer revisions, faster approvals, happier clients.
        </p>

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {features.map(({ Icon, title, text }) => (
            <div key={title} className="rounded-3xl border border-[#e3e9f7] bg-[#f8faff] p-6">
              <span className="grid size-12 place-items-center rounded-2xl bg-[#0a63e0] text-white"><Icon className="size-6" aria-hidden="true" /></span>
              <h3 className="mt-5 text-xl font-bold">{title}</h3>
              <p className="mt-2 leading-relaxed text-[#4a5a86]">{text}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 rounded-3xl bg-[#0b1f4d] p-6 text-white sm:p-10">
          <h3 className="text-2xl font-extrabold">How the free demo works</h3>
          <ol className="mt-6 grid gap-5 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s} className="flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#ff7a00] font-bold">{i + 1}</span>
                <span className="pt-1.5 leading-snug text-[#dbe5ff]">{s}</span>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-sm text-[#9db0e0]">The demo can be used once per person, so please start it when you&apos;re ready to explore.</p>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- products */
function Products({ onTry }: { onTry: () => void }) {
  return (
    <section id="products" className="scroll-mt-16 py-16 lg:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <p className="text-sm font-bold uppercase tracking-widest text-[#ff7a00]">Products</p>
        <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">{ITEMS.length} mockup styles, one place.</h2>
        <p className="mt-4 max-w-2xl text-lg text-[#4a5a86]">Pick a product category below — then start the free demo to open the editor.</p>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORY_META.map(({ kind, title, text, Icon }) => {
            const items = ITEMS.filter((i) => i.kind === kind);
            const rep = (kind === "tshirt" && items.find((i) => i.key === "tshirt-round-neck")) || items[0];
            return (
              <article key={kind} className="flex flex-col rounded-3xl border border-[#e3e9f7] bg-white p-5 shadow-[0_6px_22px_rgba(37,99,235,0.08)] transition hover:-translate-y-1 hover:border-[#0a63e0]">
                <div className="grid aspect-square place-items-center rounded-2xl bg-[#f4f7ff]" aria-hidden="true">{rep && <Art item={rep} />}</div>
                <div className="mt-4 flex items-center gap-2">
                  <Icon className="size-5 text-[#0a63e0]" aria-hidden="true" />
                  <h3 className="text-lg font-bold">{title}</h3>
                  <span className="ml-auto rounded-full bg-[#eef3ff] px-2.5 py-0.5 text-xs font-bold text-[#0a63e0]">{items.length}</span>
                </div>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-[#4a5a86]">{text}</p>
                <button type="button" onClick={onTry} className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0a63e0] hover:gap-2.5">Try in demo <ArrowRight className="size-4" aria-hidden="true" /></button>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- contact */
function Contact() {
  const [form, setForm] = useState({ name: "", mobile: "", message: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });
  const input = "w-full rounded-xl border border-[#d9e2f7] bg-white px-4 py-3 outline-none focus:border-[#0a63e0] focus:ring-4 focus:ring-[#0a63e0]/15";

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const text = `Hi, I'm ${form.name.trim()}${form.mobile.trim() ? ` (${form.mobile.trim()})` : ""}.\n${form.message.trim()}`;
    window.open(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  return (
    <section id="contact" className="scroll-mt-16 bg-white py-16 lg:py-24">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p className="text-sm font-bold uppercase tracking-widest text-[#ff7a00]">Contact us</p>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Questions, custom designs or bulk work? Let&apos;s talk.</h2>
          <p className="mt-4 text-lg text-[#4a5a86]">Message us on WhatsApp — we usually reply the same day.</p>
          <a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-3 rounded-2xl border border-[#e3e9f7] bg-[#f8faff] px-5 py-4 transition hover:border-[#16a34a]">
            <span className="grid size-11 place-items-center rounded-full bg-[#16a34a] text-white"><MessageCircle className="size-5" aria-hidden="true" /></span>
            <span><b className="block">WhatsApp</b><span className="text-[#4a5a86]">+{WHATSAPP.slice(0, 2)} {WHATSAPP.slice(2, 7)} {WHATSAPP.slice(7)}</span></span>
          </a>
        </div>

        <form onSubmit={send} className="rounded-3xl border border-[#e3e9f7] bg-[#f8faff] p-6 sm:p-8">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold">Name<input required value={form.name} onChange={set("name")} autoComplete="name" className={`${input} mt-1.5 font-normal`} /></label>
            <label className="block text-sm font-semibold">Mobile<input value={form.mobile} onChange={set("mobile")} inputMode="tel" autoComplete="tel" className={`${input} mt-1.5 font-normal`} /></label>
          </div>
          <label className="mt-4 block text-sm font-semibold">Message<textarea required rows={4} value={form.message} onChange={set("message")} className={`${input} mt-1.5 resize-none font-normal`} /></label>
          <button type="submit" className="mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-[#0a63e0] px-7 font-semibold text-white hover:bg-[#0852bd]">Send on WhatsApp <ArrowRight className="size-4" aria-hidden="true" /></button>
        </form>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ footer */
function Footer() {
  return (
    <footer className="bg-[#0b1f4d] text-[#c8d5f5]">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="text-2xl font-extrabold tracking-tight text-white">Solvit<span className="text-[#ff7a00]">Up</span></div>
          <p className="mt-1 text-sm">3D mockups for T-shirts, ID cards, lanyards and flags.</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-7 gap-y-2 text-sm font-medium">
          {NAV.map((l) => <a key={l.href} href={l.href} className="hover:text-white">{l.label}</a>)}
        </nav>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-[#8da2d6]">© SolvItUp. All rights reserved.</div>
    </footer>
  );
}