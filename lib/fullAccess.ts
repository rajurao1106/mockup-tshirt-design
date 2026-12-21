// FULL_ACCESS_DOMAINS mein likhe domain par demo ki koi limit nahi.
// Example: FULL_ACCESS_DOMAINS=idcard.myschool.com,www.printershop.in
export function fullAccessDomain(headers: Headers): string | null {
  const clean = (value: string) => value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/:].*$/, "").replace(/^www\./, "");
  const host = clean(headers.get("host") ?? "");
  const allowed = (process.env.FULL_ACCESS_DOMAINS ?? "").split(",").map(clean).filter(Boolean);
  return host && allowed.includes(host) ? host : null;
}