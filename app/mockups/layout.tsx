import { Suspense } from "react";
import DemoShell from "@/components/DemoShell";

export const metadata = { title: "Mockup products — SolvitUp", robots: { index: false, follow: false } };

const fallback = <div className="grid min-h-screen place-items-center bg-[#090a14] text-sm text-[#9699af]">Loading…</div>;

export default function MockupsLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <DemoShell>{children}</DemoShell>
    </Suspense>
  );
}