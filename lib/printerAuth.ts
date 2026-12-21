import { ADMIN_COOKIE, isValidAdminSession } from "./adminAuth";
import { demoFromCookieHeader } from "./demoSession";
import { fullAccessDomain } from "./fullAccess";

// Orders dashboard: admin (password login) sab orders dekh sakta hai;
// chalu demo session wala printer sirf apne banaye orders dekh sakta hai.
export type Actor = { kind: "admin" } | { kind: "demo"; name: string; mobile: string };

function cookie(header: string | null, name: string) {
  const part = header?.split(";").map((p) => p.trim()).find((p) => p.startsWith(`${name}=`));
  return part ? part.slice(name.length + 1) : undefined;
}

export function getActor(request: Request): Actor | null {
  const header = request.headers.get("cookie");
  if (isValidAdminSession(cookie(header, ADMIN_COOKIE))) return { kind: "admin" };
  // full access domain: us domain ke orders alag rehte hain
  const domain = fullAccessDomain(request.headers);
  if (domain) return { kind: "demo", name: domain, mobile: `domain:${domain}` };
  const demo = demoFromCookieHeader(header);
  return demo.status === "active" ? { kind: "demo", name: demo.name, mobile: demo.mobile } : null;
}

export const canAccess = (actor: Actor, order: { ownerMobile?: string }) =>
  actor.kind === "admin" || (actor.kind === "demo" && order.ownerMobile === actor.mobile);