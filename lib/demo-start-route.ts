import { NextRequest, NextResponse } from "next/server";
import {
  DEMO_COOKIE, DEMO_COOKIE_MAX_AGE, claimDemoLead, cleanMobile, cleanName, createDemoCookie, readDemoCookie,
} from "@/lib/demoSession";
import { clientIp, rateLimit } from "@/lib/rateLimit";

function sessionResponse(lead: { name: string; expiresAt: number }, cookie?: string) {
  const response = NextResponse.json({ status: "active", name: lead.name, expiresAt: lead.expiresAt, remainingMs: lead.expiresAt - Date.now() });
  if (cookie) {
    response.cookies.set(DEMO_COOKIE, cookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: DEMO_COOKIE_MAX_AGE,
    });
  }
  return response;
}

export async function POST(request: NextRequest) {
  try {
    return await handle(request);
  } catch (error) {
    console.error("Demo start failed", error);
    const message = error instanceof Error && error.message.includes("SESSION_SECRET")
      ? "Demo is not configured on the server yet (DEMO_SESSION_SECRET is missing)."
      : "Could not start the demo right now. Please try again.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function handle(request: NextRequest) {
  const limit = await rateLimit(`demo-start:${clientIp(request)}`, 10, 15 * 60);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  }

  let body: { name?: unknown; mobile?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const name = cleanName(body.name);
  const mobile = cleanMobile(body.mobile);
  if (!name) return NextResponse.json({ error: "Please enter your name (2–60 letters)." }, { status: 400 });
  if (!mobile) return NextResponse.json({ error: "Please enter a valid 10-digit mobile number." }, { status: 400 });

  // is device par pehle se demo cookie hai
  const existing = readDemoCookie(request.cookies.get(DEMO_COOKIE)?.value);
  if (existing.status === "expired") {
    return NextResponse.json({ error: "The free demo has already been used on this device.", code: "used" }, { status: 403 });
  }
  if (existing.status === "active") return sessionResponse(existing);

  const { lead, created } = await claimDemoLead(name, mobile);
  if (!created && lead.expiresAt <= Date.now()) {
    return NextResponse.json({ error: "The free demo has already been used with this mobile number.", code: "used" }, { status: 403 });
  }
  // naya ho ya 2 ghante ke andar wapas aaya ho: original expiry hi rehti hai
  return sessionResponse(lead, createDemoCookie(lead));
}