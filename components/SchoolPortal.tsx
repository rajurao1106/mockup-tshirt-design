"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { schoolApi } from "@/lib/idcardClient";
import type { PublicOrder } from "@/lib/idcardTypes";

const IdCardEditor = dynamic(() => import("./IdCardEditor"), { ssr: false });
const shell = "grid min-h-screen place-items-center bg-[#090a14] p-6 text-center text-sm text-[#9699af]";

// School ka link (/s/<token>): sirf student details, logo aur signature bharne ka page
export default function SchoolPortal({ token }: { token: string }) {
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    schoolApi(token).load()
      .then((d) => !cancelled && setOrder(d.order))
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : "Could not open this link."));
    return () => { cancelled = true; };
  }, [token]);

  if (error) return <div className={shell}><p className="max-w-sm text-base text-red-200">{error}</p></div>;
  if (!order) return <div className={shell}>Loading…</div>;
  return <IdCardEditor onBack={() => undefined} school={{ token, initial: order }} />;
}