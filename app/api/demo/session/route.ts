import { NextResponse } from "next/server";
import { DEMO_COOKIE, resetLocalDemoLeads } from "@/lib/demoSession";

// Sirf local testing ke liye: demo cookie + saved numbers saaf. Production mein 404.
// Browser mein kholein: http://localhost:3000/api/demo/reset
export async function GET() {
  if (process.env.NODE_ENV === "production") return new NextResponse("Not found", { status: 404 });
  await resetLocalDemoLeads();
  const response = NextResponse.json({ ok: true, message: "Demo reset ho gaya. Ab homepage par Try Demo se dobara shuru karein." });
  response.cookies.set(DEMO_COOKIE, "", { path: "/", maxAge: 0 });
  return response;
}