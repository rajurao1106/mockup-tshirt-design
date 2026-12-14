import { NextResponse } from "next/server";
import { ADMIN_COOKIE, createAdminSession, verifyAdminCredentials } from "@/lib/adminAuth";
import { clientIp, rateLimit } from "@/lib/rateLimit";

export async function POST(request: Request) {
  const limit = await rateLimit(`login:${clientIp(request)}`, 8, 15 * 60);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  let credentials: { username?: unknown; password?: unknown };
  try {
    credentials = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid login request" }, { status: 400 });
  }

  if (typeof credentials.username !== "string" || typeof credentials.password !== "string") {
    return NextResponse.json({ error: "Username and password are required" }, { status: 400 });
  }
  if (!verifyAdminCredentials(credentials.username, credentials.password)) {
    return NextResponse.json({ error: "Incorrect username or password" }, { status: 401 });
  }

  const session = createAdminSession();
  const response = NextResponse.json({ authenticated: true });
  response.cookies.set(ADMIN_COOKIE, session.value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: session.maxAge,
  });
  return response;
}