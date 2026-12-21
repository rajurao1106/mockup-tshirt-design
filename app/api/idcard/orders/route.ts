import { NextResponse } from "next/server";
import { getActor } from "@/lib/printerAuth";
import { OrderError, createOrder, listOrders } from "@/lib/idcardOrders";
import { clientIp, rateLimit } from "@/lib/rateLimit";

const fail = (error: unknown) => {
  if (error instanceof OrderError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error("ID card orders API failed", error);
  const message = error instanceof Error && /not configured/i.test(error.message) ? error.message : "Something went wrong. Please try again.";
  return NextResponse.json({ error: message }, { status: 500 });
};

export async function GET(request: Request) {
  const actor = getActor(request);
  if (!actor) return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  try {
    return NextResponse.json({ orders: await listOrders(actor.kind === "demo" ? { mobile: actor.mobile } : undefined), role: actor.kind }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return fail(error);
  }
}

// Printer: designed template se naya order + school ke liye link banata hai
export async function POST(request: Request) {
  const actor = getActor(request);
  if (!actor) return NextResponse.json({ error: "Your demo session has ended. Please log in again." }, { status: 401 });
  const limit = await rateLimit(`idcard-create:${clientIp(request)}`, 30, 60 * 60);
  if (!limit.allowed) return NextResponse.json({ error: "Too many links created. Please try again later." }, { status: 429 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  try {
    const order = await createOrder({
      label: body.label, background: body.background, logo: body.logo, signature: body.signature, layout: body.layout, shared: body.shared, style: body.style, fields: body.fields,
      owner: actor.kind === "demo" ? { name: actor.name, mobile: actor.mobile } : {},
    });
    return NextResponse.json({ id: order.id, path: `/s/${order.id}` });
  } catch (error) {
    return fail(error);
  }
}