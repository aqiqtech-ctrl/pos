// Aqiq Tech POS: Supabase Edge Function "emenu-pay"
// Asks Moyasar directly whether a payment is real, then marks the order paid.
// Called by menu.html after payment, and by the Moyasar webhook.
// Nothing in the request is trusted except the payment id, which is looked up at Moyasar.
//
// Secrets (Supabase, Edge Functions, Secrets):
//   MOYASAR_SECRET_KEY          used for every shop that has no key of its own
//   MOYASAR_SECRET_KEY_577420   Delamo Café's own Moyasar account
//   MOYASAR_SECRET_KEY_563632   Delamo Fast Food's own Moyasar account

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREFIX = "MOYASAR_SECRET_KEY";

// the Moyasar key of one shop: its own, or the shared one
const keyOf = (store: unknown) =>
  ((/^\d{6}$/.test(String(store)) && Deno.env.get(`${PREFIX}_${store}`)) || Deno.env.get(PREFIX) || "").trim();
const allKeys = () => [...new Set(Object.entries(Deno.env.toObject())
  .filter(([k]) => k === PREFIX || /^MOYASAR_SECRET_KEY_\d{6}$/.test(k)).map(([, v]) => v.trim()).filter(Boolean))];

function adminKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (keys.default) return keys.default;
  } catch { /* older projects don't have it */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

async function dbCall(fn: string, args: Record<string, unknown>) {
  const key = adminKey();
  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
  if (!key.startsWith("sb_")) headers.Authorization = `Bearer ${key}`;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${fn}`, {
    method: "POST", headers, body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`Database error ${res.status}: ${await res.text()}`);
  return await res.json();
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Use POST" }, 405);

  // deno-lint-ignore no-explicit-any
  let body: any;
  try { body = await req.json(); } catch { return reply({ error: "Bad request" }, 400); }

  // Moyasar sends this once when you add the webhook. The code appears in this function's Logs.
  if (body?.type === "webhook_verification") {
    console.log("Moyasar webhook verification code:", String(body?.data?.verification_code ?? "").slice(0, 12));
    return reply({ ok: true });
  }

  // The menu asks this before showing the card form: is this shop's secret key a test key or a live one?
  // It stops a customer from paying real money while the server still has the test key.
  if (body?.check) {
    const k = keyOf(body.check);
    return reply({ mode: k.startsWith("sk_live_") ? "live" : k.startsWith("sk_test_") ? "test" : "none" });
  }

  const id = String(body?.payment_id ?? body?.data?.id ?? "");
  if (!UUID.test(id)) return reply({ error: "Bad payment id" }, 400);

  const keys = allKeys();
  if (!keys.length) {
    console.error("MOYASAR_SECRET_KEY is missing");
    return reply({ error: "Payment is not set up" }, 500);
  }

  try {
    // find which of our Moyasar accounts has this payment
    // deno-lint-ignore no-explicit-any
    let p: any = null, from = "", trouble = "";
    for (const k of keys) {
      const res = await fetch(`https://api.moyasar.com/v1/payments/${id}`, { headers: { Authorization: "Basic " + btoa(k + ":") } });
      if (res.ok) { p = await res.json(); from = k; break; }
      if (res.status !== 404) trouble = `Moyasar answered ${res.status}`;
    }
    if (!p) {
      if (trouble) throw new Error(trouble);
      return reply({ error: "Payment not found" }, 404);
    }

    const orderId = String(p?.metadata?.order_id ?? "");
    if (p.status !== "paid") return reply({ status: p.status, order_id: UUID.test(orderId) ? orderId : null });
    // a payment that has nothing to do with the e-menu
    if (!UUID.test(orderId)) return reply({ status: "paid", result: "not_emenu" });

    // the money must be in the account of the shop that makes the order
    const store = await dbCall("emenu_order_store", { p_order_id: orderId });
    if (store && keyOf(store) !== from) {
      console.error("Payment needs attention: paid into another shop's account", p.id, "order", orderId);
      return reply({ status: "paid", result: "wrong_account" });
    }

    const out = await dbCall("emenu_mark_paid", {
      p_order_id: orderId, p_payment_id: p.id, p_amount_halalas: p.amount, p_currency: p.currency,
    });
    if (out.result !== "paid") console.error("Payment needs attention:", p.id, out.result);
    return reply({ status: "paid", ...out });
  } catch (e) {
    console.error(e);
    return reply({ error: "Could not confirm the payment yet" }, 502); // Moyasar will send it again
  }
});
