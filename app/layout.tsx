import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "SolvItUp — 3D Mockups for T-Shirts, ID Cards, Lanyards & Flags",
  description: "See your design on the product before you print it. Try the free 2-hour live mockup demo.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-[#ecebe2] font-sans text-[#14160f]">{children}</body>
    </html>
  );
}