import { NextResponse } from "next/server";
import { OrderError } from "@/lib/idcardOrders";
import { addByStudent, studentView } from "@/lib/idcardStudentLink";
import { clientIp, rateLimit } from "@/lib/rateLimit";

const fail = (error: unknown) => {
  if (error instanceof OrderError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error("ID card student API failed", error);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
};

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    return NextResponse.json(await studentView((await params).token), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  // poori class ek hi wifi (ek IP) se bhar sakti hai, isliye limit thodi badi
  const limit = await rateLimit(`idcard-student:${clientIp(request)}`, 300, 15 * 60);
  if (!limit.allowed) return NextResponse.json({ error: "Too many requests. Please wait a few minutes." }, { status: 429 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  try {
    await addByStudent((await params).token, (body.student ?? {}) as Record<string, unknown>, body.photo, body.customPhotos);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}