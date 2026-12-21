import { Suspense } from "react";
import StudentCard from "@/components/StudentCard";

export const metadata = { title: "Apna ID card bharein", robots: { index: false, follow: false } };

async function Join({ params }: { params: Promise<{ token: string }> }) {
  return <StudentCard token={(await params).token} />;
}

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center bg-[#090a14] text-sm text-[#9699af]">Loading…</div>}>
      <Join params={params} />
    </Suspense>
  );
}