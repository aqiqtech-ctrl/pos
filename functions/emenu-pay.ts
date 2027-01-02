// Aqiq Tech POS: Supabase Edge Function "emenu-pay"
// Makes sure a payment is real, then marks the order paid. There are two ways to be sure:
//   1. Moyasar's own message (webhook), proved by the secret token that only Moyasar and this function know.
//      Real money works this way: a live secret key needs a fixed server address, which Supabase doesn't have.
//   2. Asking Moyasar about the payment id with the secret key. Test payments work this way too.
// menu.html only sends a payment id and asks what happened. Nothing else it says is believed.
// A shop with a live key accepts only live payments, so a test card can never confirm a real order.
//
// Secrets (Supabase, Edge Functions, Secrets):
//   MOYASAR_SECRET_KEY          used for every shop that has no key of its own
//   MOYASAR_SECRET_KEY_577420   Delamo Café's own Moyasar account
//   MOYASAR_SECRET_KEY_563632   Delamo Fast Food's own Moyasar account
//   MOYASAR_WEBHOOK_TOKEN       the webhook's Secret Token. A shop with its own account: MOYASAR_WEBHOOK_TOKEN_577420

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
const tokenOf = (store: unknown) =>
  ((/^\d{6}$/.test(String(store)) && Deno.env.get(`MOYASAR_WEBHOOK_TOKEN_${store}`)) || Deno.env.get("MOYASAR_WEBHOOK_TOKEN") || "").trim();
const same = (a: string, b: string) => { // takes the same time whether the first letter or the last one is wrong
  if (b.length < 20 || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};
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

  // The menu asks this before showing the card form: can this shop's real payments be confirmed?
  // It stops a customer from paying real money before the webhook is set up.
  if (body?.check) return reply({ mode: tokenOf(body.check) ? "live" : keyOf(body.check).startsWith("sk_test_") ? "test" : "none" });

  const id = String(body?.payment_id ?? body?.data?.id ?? "");
  if (!UUID.test(id)) return reply({ error: "Bad payment id" }, 400);

  // deno-lint-ignore no-explicit-any
  const markPaid = async (p: any, orderId: string) => {
    const out = await dbCall("emenu_mark_paid", {
      p_order_id: orderId, p_payment_id: p.id, p_amount_halalas: p.amount, p_currency: p.currency,
    });
    if (out.result !== "paid") console.error("Payment needs attention:", p.id, out.result);
    return reply({ status: "paid", ...out });
  };

  try {
    // ---------- 1. Moyasar's own message ----------
    if (typeof body?.secret_token === "string" && body?.data && tokenOf("")) {
      const p = body.data, orderId = String(p?.metadata?.order_id ?? "");
      const shop = UUID.test(orderId) ? await dbCall("emenu_order_pay", { p_order_id: orderId }) : null;
      if (!same(body.secret_token, tokenOf(shop?.store))) return reply({ error: "Wrong token" }, 401);
      if (body.type !== "payment_paid" || p.status !== "paid" || !shop) return reply({ result: "ignored" });
      if ((body.live === true) !== shop.live) {
        console.error("Ignored: a", body.live === true ? "live" : "test", "payment for a shop in the other mode", p.id);
        return reply({ result: "wrong_mode" });
      }
      return await markPaid(p, orderId);
    }

    // ---------- 2. The customer's page asks ----------
    const known = await dbCall("emenu_payment_state", { p_payment_id: id });
    if (known) return reply({ status: "paid", ...known });

    // find which of our Moyasar accounts has this payment
    // deno-lint-ignore no-explicit-any
    let p: any = null, from = "", trouble = "";
    for (const k of allKeys()) {
      const res = await fetch(`https://api.moyasar.com/v1/payments/${id}`, { headers: { Authorization: "Basic " + btoa(k + ":") } });
      if (res.ok) { p = await res.json(); from = k; break; }
      if (res.status !== 404) trouble = `Moyasar answered ${res.status}`;
    }
    if (!p) {
      if (trouble) console.warn(trouble);
      return reply({ status: "waiting" }); // a live payment: Moyasar's message is on its way
    }

    const orderId = String(p?.metadata?.order_id ?? "");
    if (p.status !== "paid") return reply({ status: p.status, order_id: UUID.test(orderId) ? orderId : null });
    // a payment that has nothing to do with the e-menu
    const shop = UUID.test(orderId) ? await dbCall("emenu_order_pay", { p_order_id: orderId }) : null;
    if (!shop) return reply({ status: "paid", result: "not_emenu" });

    // the money must be in the account of the shop that makes the order, and real money when the shop is live
    if (keyOf(shop.store) !== from || from.startsWith("sk_live_") !== shop.live) {
      console.error("Payment needs attention: another account or another mode", p.id, "order", orderId);
      return reply({ status: "paid", result: "wrong_account" });
    }
    return await markPaid(p, orderId);
  } catch (e) {
    console.error(e);
    return reply({ error: "Could not confirm the payment yet" }, 502); // Moyasar will send it again
  }
});
