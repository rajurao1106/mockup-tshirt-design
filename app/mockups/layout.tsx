import DemoShell from "@/components/DemoShell";

export const metadata = { title: "Mockup products — SolvitUp", robots: { index: false, follow: false } };

export default function MockupsLayout({ children }: { children: React.ReactNode }) {
  return <DemoShell>{children}</DemoShell>;
}