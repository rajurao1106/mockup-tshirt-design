import { NextResponse } from "next/server";
import { canAccess, getActor } from "@/lib/printerAuth";
import { OrderError, getOrderWithStudents, setStatus } from "@/lib/idcardOrders";

const fail = (error: unknown) => {
  if (error instanceof OrderError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error("ID card order API failed", error);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
};

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = getActor(request);
  if (!actor) return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  try {
    const order = await getOrderWithStudents((await params).id);
    if (!order || !canAccess(actor, order)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    return NextResponse.json({ order }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = getActor(request);
  if (!actor) return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  try {
    const id = (await params).id;
    const existing = await getOrderWithStudents(id);
    if (!existing || !canAccess(actor, existing)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    const body = (await request.json().catch(() => ({}))) as { status?: unknown };
    const order = await setStatus(id, body.status);
    return NextResponse.json({ status: order.status });
  } catch (error) {
    return fail(error);
  }
}