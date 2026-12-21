import { randomBytes } from "node:crypto";
import { getJSON, setJSON } from "./store";
import { OrderError, getOrder, isOrderId, saveStudent } from "./idcardOrders";

// Common student link (/j/<token>): student sirf apna naya card jod sakta hai, kisi aur ka data nahi dikhta
const linkKey = (token: string) => `idcard:join:${token}`;
const orderKey = (id: string) => `idcard:order:${id}`;

export async function studentLinkToken(orderId: string) {
  const order = await getOrder(orderId);
  if (!order) throw new OrderError("This link is not valid.", 404);
  const token = order.studentToken ?? randomBytes(16).toString("base64url");
  await setJSON(linkKey(token), orderId);
  if (!order.studentToken) await setJSON(orderKey(orderId), { ...order, studentToken: token });
  return token;
}

async function orderOf(token: string) {
  const id = isOrderId(token) ? await getJSON<string>(linkKey(token)) : null;
  const order = id ? await getOrder(id) : null;
  if (!order) throw new OrderError("This link is not valid or has been removed.", 404);
  return order;
}

export async function studentView(token: string) {
  const { template, common, status } = await orderOf(token);
  return { template, common, closed: status === "printing" || status === "delivered" };
}

export async function addByStudent(token: string, student: Record<string, unknown>, photo: unknown, customPhotos: unknown) {
  const order = await orderOf(token);
  // id server banata hai, isliye student kisi purane record ko badal nahi sakta
  await saveStudent(order.id, { ...student, id: `j${randomBytes(12).toString("base64url")}` }, photo, undefined, customPhotos);
}