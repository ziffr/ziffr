// The framed plans of the Plan and billing page (GLOSSARY: Plan, Ziffr Cloud; ticket #2302): what the app accepts from the
// frame. The frame is another origin, so everything it says is untrusted input and is read here, strictly.

/** Where a payment or the billing portal may take the whole page: Stripe's own two hosts, nothing else. */
export const PAYMENT_HOSTS: readonly string[] = ["checkout.stripe.com", "billing.stripe.com"];

/** What the frame may say. */
export type FrameMessage = { type: "ready" } | { type: "reload" } | { type: "height"; height: number } | { type: "leave"; url: string };

/** The address when it is an https page of a payment host, without a name, password or port; else null. */
export function paymentAddress(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 4096) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password && !u.port && PAYMENT_HOSTS.includes(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}

/** A message of the frame, or null for anything else. The caller has already checked who sent it. */
export function frameMessage(data: unknown): FrameMessage | null {
  if (typeof data !== "object" || data === null) return null;
  const m = data as Record<string, unknown>;
  if (m.ziffr !== "plans") return null;
  if (m.type === "ready" || m.type === "reload") return { type: m.type };
  if (m.type === "height") return typeof m.height === "number" && Number.isFinite(m.height) ? { type: "height", height: Math.min(4000, Math.max(120, Math.ceil(m.height))) } : null;
  if (m.type === "leave") {
    const url = paymentAddress(m.url);
    return url ? { type: "leave", url } : null;
  }
  return null;
}

/** The frame's address with the Appearance added, only when it is the service's own; the token stays in the fragment. */
export function frameAddress(src: unknown, service: string, appearance: string | undefined): string | null {
  if (typeof src !== "string") return null;
  try {
    const u = new URL(src);
    if (u.origin !== service) return null;
    u.searchParams.set("theme", appearance === "light" || appearance === "dark" ? appearance : "system");
    return u.href;
  } catch {
    return null;
  }
}
