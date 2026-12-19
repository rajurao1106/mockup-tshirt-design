"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Box, Clock, Flag, Gem, Headset, IdCard, Layers, Lock, Medal, Menu, MessageCircle, Shirt, ShieldCheck, Star, X, Zap, CirclePlay } from "lucide-react";
import { ITEMS, Art, type Item } from "./HomePage";
import DemoModal, { WHATSAPP, type DemoSession } from "./DemoModal";
import { VIEW_ONLY_KEY } from "./DemoShell";

type Kind = Item["kind"];
type SessionState = { status: "loading" | "none" | "active" | "expired"; name?: string; expiresAt?: number };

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
  const router = useRouter();
  const [session, setSession] = useState<SessionState>({ status: "loading" });
  const [modal, setModal] = useState<null | "form" | "used">(null);
  const [menu, setMenu] = useState(false);

  // page khulte hi dekho ki is device par demo chal raha hai ya khatam ho chuka hai
  useEffect(() => {
    let cancelled = false;
    fetch("/api/demo/session", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error(`session ${r.status}`);
        return r.json();
      })
      .then((d: { status?: string; name?: string }) => {
        if (cancelled) return;
        let status: SessionState["status"] = d.status === "active" || d.status === "expired" ? d.status : "none";
        // number pehle use ho chuka tha (cookie nahi): is browser ko view-only maano
        try { if (status === "none" && sessionStorage.getItem(VIEW_ONLY_KEY)) status = "expired"; } catch {}
        setSession({ status, name: d.name });
        // /mockups seedha khola aur demo shuru nahi hai: form kholo
        if (status === "none" && window.location.search.includes("try=1")) setModal("form");
      })
      .catch(() => !cancelled && setSession({ status: "none" }));
    return () => { cancelled = true; };
  }, []);

  const active = session.status === "active";
  const viewOnly = session.status === "expired";

  const tryDemo = useCallback(() => {
    setMenu(false);
    if (session.status === "loading") return; // session check abhi chal raha hai
    if (session.status === "active" || session.status === "expired") router.push("/mockups");
    else setModal("form");
  }, [session.status, router]);

  const onStarted = (s: DemoSession) => {
    setSession({ status: "active", name: s.name, expiresAt: s.expiresAt });
    setModal(null);
    router.push("/mockups");
  };
  // number pehle use ho chuka: seedha view-only demo, message tab aayega jab kuch add karne jaayein
  const onUsed = () => {
    try { sessionStorage.setItem(VIEW_ONLY_KEY, "1"); } catch {}
    setSession({ status: "expired" });
    setModal(null);
    router.push("/mockups");
  };
  const closeModal = useCallback(() => setModal(null), []);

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
// Images: public/assets/homepage/hero-bg.webp (arcs background) aur public/assets/homepage/merch.webp (transparent merch collection)
const HERO_FEATURES: { Icon: typeof Gem; a: string; b: string }[] = [
  { Icon: Gem, a: "Premium", b: "Quality" },
  { Icon: Zap, a: "Fast", b: "Delivery" },
  { Icon: Headset, a: "Dedicated", b: "Support" },
  { Icon: ShieldCheck, a: "Trusted", b: "Brand" },
];

function Hero({ onTry, active, viewOnly }: { onTry: () => void; active: boolean; viewOnly: boolean }) {
  const demoText = active ? "Open Demo" : viewOnly ? "View Demo" : "Try Free Demo";

  return (
    <section className="relative isolate overflow-hidden bg-[#eaf2ff] w-full lg:flex lg:min-h-[clamp(640px,54vw,900px)] lg:items-center">
      {/* desktop: poori showcase image background hai (merch image me hi hai) */}
      <Image src="/assets/homepage/hero-showcase.webp" alt="" fill priority sizes="100vw" className="-z-10 hidden object-cover object-right-bottom lg:block" />

      <div className="mx-auto grid w-full max-w-7xl items-center gap-6 px-4 pb-0 pt-10 sm:px-6 sm:pt-14 lg:min-h-[640px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:gap-4 lg:py-16 xl:min-h-[700px]">
        <div className="max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#d6e3fb] bg-white/90 px-4 py-1.5 text-xs font-semibold text-[#1b3a7a] shadow-sm sm:text-sm">
            <Star className="size-4 fill-[#ff7a00] text-[#ff7a00]" aria-hidden="true" /> Premium Corporate Merchandise
          </span>

          <h1 className="mt-5 text-[2.9rem] font-black leading-[1.02] tracking-tight text-[#0d2a6b] sm:text-6xl lg:text-[4.4rem] xl:text-[5rem]">
            Your Brand.
            <span className="block">
              <span className="text-[#0a63e0]">Every</span>
              <span className="text-[#ff7a00]">where.</span>
            </span>
          </h1>

          <p className="mt-5 max-w-md text-base font-medium leading-relaxed text-[#1f2f5c] sm:text-lg">
            Custom merchandise to represent your brand with style and professionalism.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#products" className="inline-flex h-12 items-center gap-2 rounded-full bg-gradient-to-b from-[#ff9a1f] to-[#ff6a00] px-7 font-semibold text-white shadow-[0_10px_26px_rgba(255,106,0,0.4)] transition hover:brightness-105 active:scale-[0.98] sm:h-14 sm:px-8">
              Explore Products <ArrowRight className="size-5" aria-hidden="true" />
            </a>
            <button type="button" onClick={onTry} className="inline-flex h-12 items-center gap-2.5 rounded-full border border-[#c9d8f6] bg-white/90 px-6 font-semibold text-[#0d2a6b] shadow-sm transition hover:border-[#0a63e0] active:scale-[0.98] sm:h-14 sm:px-7">
              <CirclePlay className="size-5 text-[#0a63e0]" aria-hidden="true" /> {demoText}
            </button>
          </div>

          <ul className="mt-9 grid grid-cols-2 gap-y-4 sm:grid-cols-4 sm:gap-y-0">
            {HERO_FEATURES.map(({ Icon, a, b }, i) => (
              <li key={a} className={`flex items-center gap-2.5 sm:px-3 ${i > 0 ? "sm:border-l sm:border-[#c9d8f6]" : "sm:pl-0"}`}>
                <Icon className="size-6 shrink-0 text-[#0d2a6b]" aria-hidden="true" />
                <span className="text-xs font-semibold leading-tight text-[#1f2f5c]">{a}<br />{b}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* mobile: image text ke neeche poori width me; desktop par ye cell khali (image background me hai) */}
        <div className="-mx-4 sm:-mx-6 lg:hidden">
          <Image src="/assets/homepage/hero-showcase.webp" alt="SolvitUp branded merchandise: T-shirt, tote bag, cap, mug, notebook, pen, lanyard with ID card and flag" width={1693} height={929} priority sizes="100vw" className="h-auto w-full" />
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