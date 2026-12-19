// Upstash Redis set ho to limit sab servers par ek jaisi rehti hai, warna memory fallback
const memory = new Map<string, { count: number; expiresAt: number }>();

export function clientIp(request: Request) {
  return (request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown").trim().slice(0, 128);
}

export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (url && token) {
    try {
      const res = await fetch(`${url}/pipeline`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify([["SET", key, "0", "EX", windowSeconds, "NX"], ["INCR", key], ["TTL", key]]),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`Upstash ${res.status}`);
      const [, count, ttl] = (await res.json()) as { result: number }[];
      return { allowed: count.result <= limit, retryAfter: Math.max(1, ttl.result) };
    } catch (error) {
      console.error("Rate limit store unavailable", error);
    }
  }
  const now = Date.now();
  for (const [k, v] of memory) if (v.expiresAt <= now) memory.delete(k);
  const entry = memory.get(key) ?? { count: 0, expiresAt: now + windowSeconds * 1000 };
  entry.count += 1;
  memory.set(key, entry);
  return { allowed: entry.count <= limit, retryAfter: Math.ceil((entry.expiresAt - now) / 1000) };
}