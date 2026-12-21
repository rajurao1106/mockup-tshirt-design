import { NextResponse } from "next/server";
import {
  OrderError, deleteStudent, getOrderWithStudents, isOrderId, saveStudent, setCommonCustom, setCommonImage, submitOrder, toPublic,
} from "@/lib/idcardOrders";
import { studentLinkToken } from "@/lib/idcardStudentLink";
import { clientIp, rateLimit } from "@/lib/rateLimit";

// School ka link: login nahi chahiye, token hi chaabi hai (unguessable). Submit ke baad sab lock.
const fail = (error: unknown) => {
  if (error instanceof OrderError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error("ID card public API failed", error);
  const message = error instanceof Error && /not configured/i.test(error.message) ? error.message : "Something went wrong. Please try again.";
  return NextResponse.json({ error: message }, { status: 500 });
};

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const token = (await params).token;
    const order = isOrderId(token) ? await getOrderWithStudents(token) : null;
    if (!order) return NextResponse.json({ error: "This link is not valid or has been removed." }, { status: 404 });
    return NextResponse.json({ order: toPublic(order) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  if (!isOrderId(token)) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
  const limit = await rateLimit(`idcard-public:${clientIp(request)}`, 900, 15 * 60);
  if (!limit.allowed) return NextResponse.json({ error: "Too many requests. Please wait a few minutes." }, { status: 429 });

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  try {
    switch (body.action) {
      case "saveStudent": {
        const student = await saveStudent(token, (body.student ?? {}) as Record<string, unknown>, body.photo, body.shared, body.customPhotos, body.commonCustom);
        return NextResponse.json({ student });
      }
      case "deleteStudent":
        await deleteStudent(token, body.studentId);
        return NextResponse.json({ ok: true });
      case "setImage":
        return NextResponse.json({ url: await setCommonImage(token, body.kind, body.data) });
      case "setCustom":
        return NextResponse.json({ value: await setCommonCustom(token, body.fieldId, body.value) });
      case "studentLink":
        return NextResponse.json({ path: `/j/${await studentLinkToken(token)}` });
      case "submit":
        await submitOrder(token);
        return NextResponse.json({ ok: true });
      default:
        return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
  } catch (error) {
    return fail(error);
  }
}