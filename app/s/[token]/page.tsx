import { Suspense } from "react";
import SchoolPortal from "@/components/SchoolPortal";

export const metadata = { title: "ID card details", robots: { index: false, follow: false } };

async function Open({ params }: { params: Promise<{ token: string }> }) {
  return <SchoolPortal token={(await params).token} />;
}

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center bg-[#090a14] text-sm text-[#9699af]">Loading…</div>}>
      <Open params={params} />
    </Suspense>
  );
}