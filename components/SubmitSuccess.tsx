// Submit ke baad ki screen: lanyard par latakta ID card, tick aur confetti
const COLORS = ["#8d4bff", "#22c55e", "#ffb020", "#22b8f0", "#f472b6"];

const CSS = `
.sx-card{transform-origin:50% -110px;animation:sx-drop 1.6s cubic-bezier(.3,.7,.3,1) both}
.sx-tick{stroke-dasharray:48;stroke-dashoffset:48;animation:sx-draw .5s .9s ease-out forwards}
.sx-pop{animation:sx-pop .5s .6s cubic-bezier(.2,1.6,.4,1) both}
.sx-text{animation:sx-up .6s 1.1s ease-out both}
.sx-bit{position:absolute;top:-16px;width:8px;height:14px;border-radius:2px;animation:sx-fall linear both}
@keyframes sx-drop{0%{opacity:0;transform:translateY(-240px) rotate(-14deg)}35%{opacity:1;transform:rotate(9deg)}55%{transform:rotate(-5deg)}75%{transform:rotate(2deg)}100%{transform:none}}
@keyframes sx-draw{to{stroke-dashoffset:0}}
@keyframes sx-pop{from{transform:scale(0)}}
@keyframes sx-up{from{opacity:0;transform:translateY(14px)}}
@keyframes sx-fall{to{transform:translate3d(var(--x),105vh,0) rotate(720deg)}}
@media (prefers-reduced-motion:reduce){.sx-card,.sx-pop,.sx-text{animation:none}.sx-tick{animation:none;stroke-dashoffset:0}.sx-bit{display:none}}
`;

export default function SubmitSuccess({ name, photo }: { name: string; photo?: string }) {
  return (
    <main className="relative flex min-h-screen flex-col items-center overflow-hidden bg-[#090a14] px-6 pb-10 text-center text-[#f5f4ff]">
      <style>{CSS}</style>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {Array.from({ length: 48 }, (_, i) => (
          <span key={i} className="sx-bit" style={{ left: `${(i * 37) % 100}%`, background: COLORS[i % COLORS.length], animationDelay: `${0.7 + (i % 12) * 0.12}s`, animationDuration: `${2.4 + (i % 5) * 0.35}s`, ["--x" as string]: `${((i * 53) % 160) - 80}px` }} />
        ))}
      </div>

      <div className="sx-card flex flex-col items-center">
        <div aria-hidden="true" className="h-24 w-3 bg-gradient-to-b from-[#2a0b73] to-[#8d4bff]" />
        <div aria-hidden="true" className="h-4 w-8 rounded bg-[#9699af]" />
        <div className="relative -mt-1 w-44 rounded-2xl bg-white p-4 shadow-[0_24px_60px_rgba(102,28,255,.45)]">
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#d9dae6]" />
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" className="mx-auto h-28 w-24 rounded-xl object-cover" />
          ) : (
            <div className="mx-auto h-28 w-24 rounded-xl bg-[#e4e5ee]" />
          )}
          <p className="mt-3 truncate text-sm font-bold text-[#1b1d2e]">{name}</p>
          <div className="mx-auto mt-2 h-1.5 w-20 rounded-full bg-[#661cff]" />
          <span className="sx-pop absolute -bottom-4 -right-4 grid size-14 place-items-center rounded-full border-4 border-[#090a14] bg-[#22c55e]">
            <svg viewBox="0 0 40 40" className="size-8" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path className="sx-tick" d="M8 21l8 8 16-17" />
            </svg>
          </span>
        </div>
      </div>

      <div role="status" className="sx-text mt-10 max-w-sm">
        <h1 className="text-2xl font-extrabold">Dhanyavaad, {name}!</h1>
        <p className="mt-2 text-base text-[#c3c5da]">Aapki details submit ho gayi hain. Ab aapka ID card printing ke liye taiyar hoga.</p>
      </div>
    </main>
  );
}