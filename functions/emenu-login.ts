// Aqiq Tech POS: Supabase Edge Function "emenu-login"
// Sends an e-menu customer a 6-digit SMS code through Authentica, then checks it.
// Called by emenu-login.js:  { action: "send", phone }  and  { action: "verify", phone, code }
// The limits, the 5 minutes and the 5 tries are kept by the database (20_emenu_login.sql).
//
// Secrets (Supabase, Edge Functions, Secrets):
//   AUTHENTICA_API_KEY        from the Authentica portal
//   AUTHENTICA_TEMPLATE_ID    optional, the message text chosen in Authentica → Templates (1 if empty)
//
// In this function's settings, "Verify JWT" must be OFF: customers have no POS account.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
// a fingerprint that can't be worked out from the database alone
async function seal(key: string, s: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(s)));
}
function newCode(): string { // 000000 to 999999, every one equally likely
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= 4294000000);
  return String(a[0] % 1000000).padStart(6, "0");
}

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
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Database error ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Use POST" }, 405);

  // deno-lint-ignore no-explicit-any
  let body: any;
  try { body = await req.json(); } catch { return reply({ error: "Bad request" }, 400); }
  const phone = String(body?.phone ?? "");
  if (!/^05\d{8}$/.test(phone)) return reply({ error: "phone" });

  const apiKey = (Deno.env.get("AUTHENTICA_API_KEY") ?? "").trim();
  if (!apiKey) {
    console.error("AUTHENTICA_API_KEY is missing");
    return reply({ error: "off" });
  }

  try {
    if (body.action === "send") {
      const code = newCode();
      const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
      const start = await dbCall("emenu_code_start", {
        p_phone: phone, p_ip: ip ? (await seal(apiKey, "ip:" + ip)).slice(0, 32) : "", p_hash: await seal(apiKey, `${phone}:${code}`),
      });
      if (start.error) {
        if (start.error === "full") console.error("The daily limit of SMS codes was reached");
        return reply(start);
      }
      let sent = false, why = "";
      try {
        const res = await fetch("https://api.authentica.sa/api/v2/send-otp", {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json", "X-Authorization": apiKey },
          body: JSON.stringify({
            method: "sms", phone: "+966" + phone.slice(1), otp: code,
            template_id: Number(Deno.env.get("AUTHENTICA_TEMPLATE_ID")) || 1,
          }),
          signal: AbortSignal.timeout(15000),
        });
        const out = await res.json().catch(() => null);
        sent = res.ok && out?.success === true;
        why = `${res.status} ${String(out?.message ?? "").slice(0, 200)}`;
      } catch (e) { why = String(e); }
      if (!sent) {
        console.error("Authentica did not send the code:", why.replaceAll(code, "******"));
        await dbCall("emenu_code_failed", { p_id: start.id });
        return reply({ error: "send" });
      }
      return reply({ ok: true });
    }

    if (body.action === "verify") {
      const code = String(body?.code ?? "");
      if (!/^\d{6}$/.test(code)) return reply({ error: "wrong" });
      const token = hex(crypto.getRandomValues(new Uint8Array(32)));
      const out = await dbCall("emenu_code_check", { p_phone: phone, p_hash: await seal(apiKey, `${phone}:${code}`), p_token_hash: await sha(token) });
      return reply(out.ok ? { ok: true, token } : out);
    }
    return reply({ error: "Bad request" }, 400);
  } catch (e) {
    console.error(e);
    return reply({ error: "send" }, 502);
  }
});
