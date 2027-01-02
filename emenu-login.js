// Aqiq Tech POS: emenu-login.js, the customer's sign-in by mobile number.
// Shared by menu.html and my-orders.html. Load it after config.js.
// The number is confirmed once by SMS. Then this phone keeps a sign-in key, and the database looks the number up from it.
const Login = (() => {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.POS_CONFIG;
  const KEY = "em_login";
  const T = {
    ar: { hi: "أهلاً ", who: "عرّفنا باسمك", who2: "يبقى اسمك مع رقمك في كل طلباتك، ويمكن تغييره مرة كل 7 أيام.", locked: "تقدر تغيّر الاسم مرة كل 7 أيام.", first: "الاسم الأول", last: "الاسم الأخير", save: "حفظ ومتابعة", badname: "اكتب الاسم الأول والأخير", title: "تأكيد رقم الجوال", sent: "أرسلنا رمزاً من 6 أرقام إلى ", code: "رمز التحقق", ok: "تأكيد", again: "إرسال رمز جديد", in: "إرسال رمز جديد بعد ", back: "تغيير الرقم", sending: "نرسل الرمز…",
      once: "نطلب الرمز مرة واحدة فقط، وتبقى مسجلاً على هذا الجهاز.", offers: "أرسلوا لي عروض ", offers2: " (اختياري، وتقدر توقفها من طلباتي)",
      wrong: "الرمز غير صحيح. المحاولات المتبقية: ", expired: "انتهى هذا الرمز. اطلب رمزاً جديداً.", many: "طلبت رموزاً كثيرة. حاول بعد ساعة.", full: "تعذر إرسال الرموز الآن. تواصل مع المحل.", send: "تعذر إرسال الرمز. حاول مرة أخرى بعد قليل.", off: "تعذر إرسال الرموز الآن. تواصل مع المحل.",
      phone: "أكمل رقم الجوال: 8 أرقام بعد 05", six: "اكتب الرمز من 6 أرقام", net: "تعذر الاتصال. تأكد من الإنترنت وحاول مرة أخرى." },
    en: { hi: "Hello ", who: "What's your name?", who2: "Your name stays with your number for all your orders. You can change it once every 7 days.", locked: "The name can be changed once every 7 days.", first: "First name", last: "Last name", save: "Save and continue", badname: "Write your first and last name", title: "Confirm your number", sent: "We sent a 6-digit code to ", code: "SMS code", ok: "Confirm", again: "Send a new code", in: "Send a new code in ", back: "Change number", sending: "Sending the code…",
      once: "We ask only once. You stay signed in on this phone.", offers: "Send me offers from ", offers2: " (optional, you can stop it in My orders)",
      wrong: "That code isn't right. Tries left: ", expired: "This code has ended. Ask for a new one.", many: "Too many codes were requested. Try again in an hour.", full: "We can't send codes right now. Please contact the shop.", send: "The code wasn't sent. Try again in a moment.", off: "We can't send codes right now. Please contact the shop.",
      phone: "Complete the mobile number: 8 digits after 05", six: "Type the 6-digit code", net: "Can't connect. Check your internet and try again." },
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const digits = (v) => String(v || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[^\d]/g, "");
  let mem = null; // when the browser refuses to keep anything, the sign-in lasts until the page is closed
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY)) || mem; } catch { return mem; } };
  const save = (v) => { mem = v; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
  const clear = () => { mem = null; try { localStorage.removeItem(KEY); } catch {} };

  async function post(path, body) {
    const res = await fetch(SUPABASE_URL + path, { method: "POST", headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const text = await res.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
    return { ok: res.ok, data };
  }
  async function rpc(fn, args) {
    const r = await post(`/rest/v1/rpc/${fn}`, args);
    if (!r.ok) throw new Error(r.data?.message || "net");
    return r.data;
  }
  const ask = async (body) => { try { return (await post("/functions/v1/emenu-login", body)).data || { error: "send" }; } catch { return { error: "net" }; } };

  // the name belongs to the number: asked from the database, so a new phone knows it too
  async function sync() {
    const me = get(); if (!me?.token) return null;
    const r = await rpc("emenu_me", { p_token: me.token });
    if (!r) { clear(); return null; }
    save({ token: me.token, phone: r.phone, first: r.first_name || "", last: r.last_name || "", from: r.name_from || null });
    return get();
  }
  let waitUntil = {}; // by number: when a new code may be asked for
  return {
    get, save, clear, rpc, digits,
    token: () => get()?.token || null,
    mask: (p) => String(p).slice(0, 2) + "•••••" + String(p).slice(-3),
    sync,
    name: () => { const m = get(); return m?.first ? `${m.first} ${m.last}` : ""; },
    hello: (lang) => { const m = get(); return m?.first ? T[lang].hi + m.first : ""; },
    // first and last name, once. done() is called when they are saved.
    askName(box, { lang, done }) {
      const t = T[lang], me = get() || {}, $ = (s) => box.querySelector(s);
      box.innerHTML = `<h2>${t.who}</h2><p class="muted">${t.who2}</p><form id="n-form">
        <label class="field">${t.first}<input id="n-first" autocomplete="given-name" maxlength="25" value="${esc(me.first)}" /></label>
        <label class="field">${t.last}<input id="n-last" autocomplete="family-name" maxlength="30" value="${esc(me.last)}" /></label>
        <div class="err" id="n-err" role="alert"></div><button class="main center" id="n-save">${t.save}</button></form>`;
      $("#n-first").focus();
      $("#n-form").oninput = () => ($("#n-err").textContent = "");
      $("#n-form").onsubmit = async (e) => {
        e.preventDefault();
        const first = $("#n-first").value.trim(), last = $("#n-last").value.trim();
        if (first.length < 2 || last.length < 2) { $(first.length < 2 ? "#n-first" : "#n-last").focus(); return ($("#n-err").textContent = t.badname); }
        $("#n-save").disabled = true;
        try {
          const r = await rpc("emenu_save_name", { p_token: get()?.token, p_first: first, p_last: last });
          save({ ...get(), first: r.first_name, last: r.last_name, from: r.name_from || null });
          done();
        } catch (x) { if ($("#n-err")) { $("#n-err").textContent = /first and last/.test(x.message) ? t.badname : /7 days/.test(x.message) ? t.locked : t.net; $("#n-save").disabled = false; } }
      };
    },
    async out() { const k = get()?.token; clear(); if (k) await rpc("emenu_sign_out", { p_token: k }).catch(() => {}); },

    // the box after the fixed 05: accepts a number typed, pasted or filled in by the phone
    phoneBox(input) {
      let before = input.value.length;
      input.oninput = () => {
        let d = digits(input.value);
        if (d.length - before > 1) d = d.replace(/^(00)?966(?=0?5\d{8}$)/, "").replace(/^0?5(?=\d{8}$)/, ""); // the whole number at once
        else if (/^05\d{8}$/.test(d)) d = d.slice(2); // typed the 05 again out of habit
        d = d.slice(0, d.startsWith("05") ? 10 : 8);
        input.value = d; before = d.length;
      };
    },

    // Sends the code and shows the box for it. offersFor: the shop's name, or null to leave the question out.
    // done(offers) is called when the number is confirmed; back() when the customer wants another number.
    confirm(box, { phone, lang, offersFor, done, back }) {
      const t = T[lang], $ = (s) => box.querySelector(s);
      let timer, sms;
      const err = (k, more = "") => { if ($("#l-err")) $("#l-err").textContent = k ? t[k] + more : ""; };
      box.innerHTML = `<h2>${t.title}</h2><p id="l-sent" role="status">${t.sending}</p>
        <form id="l-form"><label class="field">${t.code}<input id="l-code" name="one-time-code" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code" maxlength="6" dir="ltr" disabled style="text-align:center;font-size:28px;letter-spacing:10px;font-weight:700" /></label>
        ${offersFor ? `<label class="rem"><input type="checkbox" id="l-offers" /><span>${t.offers}${esc(offersFor)}<small class="muted">${t.offers2}</small></span></label>` : ""}
        <div class="err" id="l-err" role="alert"></div>
        <button class="main center" id="l-go" disabled>${t.ok}</button></form>
        <button class="second" id="l-again" type="button" disabled>${t.again}</button><button class="second" id="l-back" type="button">${t.back}</button>
        <p class="muted" style="text-align:center">${t.once}</p>`;
      const tick = () => {
        clearTimeout(timer);
        if (!$("#l-again")) return; // the customer left this step
        const s = Math.ceil(((waitUntil[phone] || 0) - Date.now()) / 1000);
        $("#l-again").disabled = s > 0;
        $("#l-again").textContent = s > 0 ? `${t.in}${s}` : t.again;
        if (s > 0) timer = setTimeout(tick, 1000);
      };
      const ready = () => {
        $("#l-sent").innerHTML = `${t.sent}<b dir="ltr">${esc(phone)}</b>`;
        $("#l-code").disabled = $("#l-go").disabled = false; $("#l-code").focus(); tick();
        // Android Chrome can read this one SMS and write the code, if its last line is "@pos.aqiqtech.com #123456". iPhone offers it above the keyboard.
        if ("OTPCredential" in window) {
          sms?.abort(); sms = new AbortController();
          navigator.credentials.get({ otp: { transport: ["sms"] }, signal: sms.signal }).then((c) => { if (c?.code && $("#l-code")) { $("#l-code").value = digits(c.code).slice(0, 6); if (!$("#l-go").disabled) check(); } }, () => {});
        }
      };
      const send = async () => {
        err(""); $("#l-again").disabled = true; $("#l-sent").textContent = t.sending;
        const r = await ask({ action: "send", phone });
        if (!$("#l-form")) return;
        if (r.ok) { waitUntil[phone] = Date.now() + 60000; $("#l-code").value = ""; return ready(); }
        if (r.error === "wait") { waitUntil[phone] = Date.now() + r.seconds * 1000; return ready(); } // a code is already on its way
        $("#l-sent").textContent = ""; err(t[r.error] ? r.error : "send"); tick();
      };
      const check = async () => {
        const code = digits($("#l-code").value);
        if (code.length !== 6) return err("six");
        err(""); $("#l-go").disabled = true;
        const r = await ask({ action: "verify", phone, code });
        if (!$("#l-form")) return;
        if (!r.ok) {
          $("#l-go").disabled = false; $("#l-code").select();
          return err(t[r.error] ? r.error : "net", r.error === "wrong" && r.left != null ? r.left : "");
        }
        clearTimeout(timer); sms?.abort(); delete waitUntil[phone];
        const old = get()?.token; // another number was signed in here
        const offers = !!$("#l-offers")?.checked;
        save({ token: r.token, phone });
        if (old) rpc("emenu_sign_out", { p_token: old }).catch(() => {});
        try { await sync(); } catch {}
        if (!$("#l-form")) return; // closed meanwhile
        if (get()?.first) return done(offers);
        this.askName(box, { lang, done: () => done(offers) });
      };
      $("#l-code").oninput = () => { $("#l-code").value = digits($("#l-code").value).slice(0, 6); err(""); if ($("#l-code").value.length === 6 && !$("#l-go").disabled) check(); };
      $("#l-form").onsubmit = (e) => { e.preventDefault(); if (!$("#l-go").disabled) check(); };
      $("#l-again").onclick = send; $("#l-back").onclick = () => { clearTimeout(timer); sms?.abort(); back(); };
      if ((waitUntil[phone] || 0) > Date.now()) ready(); else send();
    },
  };
})();
