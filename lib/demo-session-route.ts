import { NextRequest, NextResponse } from "next/server";
import { DEMO_COOKIE, readDemoCookie } from "@/lib/demoSession";
import { fullAccessDomain } from "@/lib/fullAccess";

export async function GET(request: NextRequest) {
  const domain = fullAccessDomain(request.headers);
  if (domain) {
    const remainingMs = 3650 * 24 * 60 * 60 * 1000;
    return NextResponse.json({ status: "active", full: true, name: domain, expiresAt: Date.now() + remainingMs, remainingMs }, { headers: { "Cache-Control": "no-store" } });
  }
  const state = readDemoCookie(request.cookies.get(DEMO_COOKIE)?.value);
  const headers = { "Cache-Control": "no-store" };
  if (state.status === "none") return NextResponse.json({ status: "none" }, { headers });
  return NextResponse.json(
    { status: state.status, name: state.name, expiresAt: state.expiresAt, remainingMs: Math.max(0, state.expiresAt - Date.now()) },
    { headers },
  );
}