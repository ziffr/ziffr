// Installation Overview (spec 0084 ticket B13): the link to the dogfood dashboard, a Dashboard the operator made for
// this Installation's own numbers. Pure. The address comes from the server's environment; anything that is not a
// dashboard page here or an https page is ignored, so a mistake shows no link rather than a strange one.

/** The address to link to, or null when `ZIFFR_DOGFOOD_DASHBOARD_URL` is unset or not usable. */
export function dogfoodDashboardUrl(value: string | undefined): string | null {
  const v = value?.trim() ?? "";
  if (/^\/dashboards\/\d{1,10}$/.test(v)) return v;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}
