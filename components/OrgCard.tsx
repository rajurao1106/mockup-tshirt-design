"use client";

import type { CSSProperties, PointerEvent as RPointerEvent } from "react";
import { CARD_H, CARD_W, ORG_TOKEN, type El, type Template } from "@/lib/orgStore";

type Props = {
  tpl: Pick<Template, "bg" | "bgImage" | "els">;
  orgName: string;
  scale: number;
  selectedId?: string | null;
  onElDown?: (e: RPointerEvent, el: El, mode: "move" | "resize") => void; // sirf editor me
  onBgDown?: () => void;
};

/** ID card ka preview. Card 540 x 856 ke coordinates me bana hai aur scale se chhota/bada dikhta hai. */
export default function OrgCard({ tpl, orgName, scale, selectedId, onElDown, onBgDown }: Props) {
  const inner: CSSProperties = {
    width: CARD_W, height: CARD_H, transform: `scale(${scale})`, transformOrigin: "top left", position: "absolute", left: 0, top: 0,
    background: tpl.bgImage ? `${tpl.bg} url(${tpl.bgImage}) center / cover no-repeat` : tpl.bg, overflow: "hidden",
  };
  return (
    <div style={{ width: CARD_W * scale, height: CARD_H * scale }} className="relative shrink-0 overflow-hidden rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.25)]">
      <div style={inner} onPointerDown={onBgDown}>
        {tpl.els.map((el) => {
          const sel = el.id === selectedId;
          const box: CSSProperties = { position: "absolute", left: el.x, top: el.y, width: el.w, touchAction: "none", cursor: onElDown ? "move" : "default", outline: sel ? "3px solid #0a63e0" : "none", outlineOffset: 3 };
          return (
            <div key={el.id} style={box} onPointerDown={onElDown ? (e) => onElDown(e, el, "move") : undefined}>
              {el.type === "text" ? (
                <div style={{ fontSize: el.size ?? 32, color: el.color ?? "#1b1d2e", fontWeight: el.bold ? 800 : 500, textAlign: el.align ?? "left", lineHeight: 1.15, whiteSpace: "pre-wrap", wordBreak: "break-word", userSelect: "none" }}>
                  {(el.text ?? "").split(ORG_TOKEN).join(orgName || "Organization Name")}
                </div>
              ) : el.src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={el.src} alt="" draggable={false} style={{ display: "block", width: "100%", height: el.h, objectFit: "cover", borderRadius: `${el.radius ?? 0}%`, userSelect: "none" }} />
              ) : (
                <div style={{ width: "100%", height: el.h, borderRadius: `${el.radius ?? 0}%`, background: "#d6d9e6", color: "#7b8194", display: "grid", placeItems: "center", fontSize: 28, fontWeight: 700 }}>Photo</div>
              )}
              {sel && onElDown && (
                <span onPointerDown={(e) => onElDown(e, el, "resize")} style={{ position: "absolute", right: -14, bottom: -14, width: 26, height: 26, borderRadius: 99, background: "#0a63e0", border: "3px solid #fff", cursor: "nwse-resize", touchAction: "none" }} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}