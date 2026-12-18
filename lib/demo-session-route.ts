import { NextRequest, NextResponse } from "next/server";
import { DEMO_COOKIE, readDemoCookie } from "@/lib/demoSession";

export async function GET(request: NextRequest) {
  const state = readDemoCookie(request.cookies.get(DEMO_COOKIE)?.value);
  const headers = { "Cache-Control": "no-store" };
  if (state.status === "none") return NextResponse.json({ status: "none" }, { headers });
  return NextResponse.json(
    { status: state.status, name: state.name, expiresAt: state.expiresAt, remainingMs: Math.max(0, state.expiresAt - Date.now()) },
    { headers },
  );
}