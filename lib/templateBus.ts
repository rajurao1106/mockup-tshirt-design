import { useEffect, useRef } from "react";

// template picker aur editors ke beech ka connection
export const APPLY_TEMPLATE = "apply-template";
export const TEMPLATE_PRODUCT = "template-product";

export function useTemplate(handler: (file: File | null) => void) {
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; });
  useEffect(() => {
    const on = (e: Event) => ref.current((e as CustomEvent<File | null>).detail);
    window.addEventListener(APPLY_TEMPLATE, on);
    return () => window.removeEventListener(APPLY_TEMPLATE, on);
  }, []);
}