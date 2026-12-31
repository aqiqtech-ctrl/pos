// TEST LINK ONLY: practice.js. Replaces the connection to Supabase with a practice database inside this browser.
// It runs the same SQL files as the live system. Nothing here can reach the live database.
(() => {
  const FILES = ["practice", "01_schema", "02_logic", "03_security", "04_sample_data", "05_management", "07_receipt_sessions", "09_order_changes", "11_store_ids", "12_sizes", "practice-after", "13_business_profile"];
  const LIB = window.PRACTICE_LIB || "https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.4/dist/index.js";
  const ls = { get: () => { try { return JSON.parse(localStorage.getItem("practice_user")); } catch { return null; } }, set: (v) => (v ? localStorage.setItem("practice_user", JSON.stringify(v)) : localStorage.removeItem("practice_user")) };

  // ---------- notice ----------
  const note = document.createElement("div");
  note.style.cssText = "position:fixed;bottom:0;left:0;right:0;z-index:40;background:#1d4ed8;color:#fff;text-align:center;font:600 12px/1.3 Inter,sans-serif;padding:4px 10px;pointer-events:none";
  const say = (t) => (note.textContent = t);
  const TEST = "TEST LINK · practice data, saved only in this browser";
  say("TEST LINK · preparing the practice database, up to a minute the first time…");
  document.body.append(note);

  const ready = (async () => {
    const { PGlite } = await import(LIB);
    const pg = await PGlite.create("idb://aqiq-practice-1");
    const { rows } = await pg.query("select to_regclass('public.practice_ready') is not null as ok");
    if (!rows[0].ok) {
      await pg.exec("drop schema if exists public cascade; drop schema if exists auth cascade; drop schema if exists storage cascade; drop schema if exists pos_backup cascade; create schema public; drop role if exists anon; drop role if exists authenticated;");
      for (const f of FILES) {
        const res = await fetch(`${f}.sql`, { cache: "no-store" });
        if (!res.ok) throw new Error(f + ".sql is missing");
        await pg.exec((await res.text()).replace(/create extension[^;]+;/g, ""));
      }
      await pg.exec("create table public.practice_ready(ok int); revoke all on public.practice_ready from authenticated;");
    }
    say(TEST);
    return pg;
  })();
  ready.catch((e) => { console.error(e); say("TEST LINK · the practice database didn't start: " + e.message); });

  // every call runs as the signed-in person, so the same security rules apply
  const as = async (fn) => {
    const pg = await ready;
    try {
      return { data: await pg.transaction(async (tx) => {
        await tx.query("select set_config('app.uid', $1, true)", [ls.get()?.id || ""]);
        await tx.exec("set local role authenticated");
        return fn(tx);
      }), error: null };
    } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
  };

  // ---------- db.from(...) ----------
  const id = (s) => { if (!/^\w+$/.test(s)) throw new Error("bad name " + s); return `"${s}"`; };
  const LINKS = { customers: ["customer_id"], suppliers: ["supplier_id"], addon_options: ["addon_id"], inventory_items: ["inventory_item_id"], order_line_addons: ["order_line_id", 1] };
  class Query {
    constructor(t) { Object.assign(this, { t, op: "select", cols: "*", where: [], args: [], orders: [] }); }
    arg(v) { this.args.push(v); return "$" + this.args.length; }
    select(c = "*") { this.cols = c; this.back = true; return this; }
    insert(r) { this.op = "insert"; this.row = [].concat(r); return this; }
    update(r) { this.op = "update"; this.row = r; return this; }
    delete() { this.op = "delete"; return this; }
    cmp(c, o, v) { this.where.push([c, o, v]); return this; }
    eq(c, v) { return this.cmp(c, "=", v); } gte(c, v) { return this.cmp(c, ">=", v); } lte(c, v) { return this.cmp(c, "<=", v); } lt(c, v) { return this.cmp(c, "<", v); }
    is(c, v) { return this.cmp(c, "is", v); } not(c, o, v) { return this.cmp(c, "is not", v); }
    order(c, o = {}) { this.orders.push(`t.${id(c)} ${o.ascending === false ? "desc" : "asc"}`); return this; }
    limit(n) { this.max = Number(n); return this; }
    single() { this.one = true; return this; }
    list() { // "*, customers(name, phone)"
      const own = [], linked = [];
      for (const m of this.cols.matchAll(/(\w+)\s*\(([^)]*)\)|(\*|\w+)/g)) {
        if (m[3]) own.push(m[3]);
        else {
          const [fk, many] = LINKS[m[1]];
          const obj = `jsonb_build_object(${m[2].split(",").map((c) => `'${c.trim()}', x.${id(c.trim())}`).join(", ")})`;
          linked.push(`'${m[1]}', (select ${many ? `coalesce(jsonb_agg(${obj}), '[]')` : obj} from public.${id(m[1])} x where ${many ? `x.${fk} = t.id` : `x.id = t.${fk}`})`);
        }
      }
      const base = own.includes("*") ? "to_jsonb(t)" : `jsonb_build_object(${own.map((c) => `'${c}', t.${id(c)}`).join(", ")})`;
      return base + (linked.length ? ` || jsonb_build_object(${linked.join(", ")})` : "");
    }
    run() {
      return as(async (tx) => {
        const tbl = `public.${id(this.t)}`;
        const cond = () => (this.where.length ? " where " + this.where.map(([c, o, v]) => (v === null ? `t.${id(c)} ${o} null` : `t.${id(c)} ${o} ${this.arg(v)}`)).join(" and ") : "");
        let sql;
        if (this.op === "select") sql = `select ${this.list()} as r from ${tbl} t${cond()}${this.orders.length ? " order by " + this.orders.join(", ") : ""}${this.max ? " limit " + this.max : ""}`;
        else if (this.op === "delete") sql = `delete from ${tbl} t${cond()} returning to_jsonb(t) as r`;
        else {
          const rows = [].concat(this.row), cols = [...new Set(rows.flatMap(Object.keys))].filter((c) => rows[0][c] !== undefined);
          const src = this.arg(JSON.stringify(rows));
          sql = this.op === "insert"
            ? `insert into ${tbl} as t (${cols.map(id)}) select ${cols.map(id)} from jsonb_populate_recordset(null::${tbl}, ${src}::jsonb)${this.back ? ` returning ${this.list()} as r` : ""}`
            : `update ${tbl} t set ${cols.map((c) => `${id(c)} = s.${id(c)}`)} from jsonb_populate_recordset(null::${tbl}, ${src}::jsonb) s${cond()} returning ${this.list()} as r`;
        }
        const out = (await tx.query(sql, this.args)).rows.map((x) => x.r);
        if (this.one && out.length !== 1) throw new Error("Row not found");
        return this.one ? out[0] : out;
      });
    }
    then(ok, no) { return this.run().then(ok, no); }
  }

  // ---------- db.rpc(...) ----------
  const kinds = {};
  const rpc = (name, args = {}) => as(async (tx) => {
    const k = (kinds[name] ||= (await tx.query("select p.proretset as many, t.typtype = 'c' as row from pg_proc p join pg_type t on t.oid = p.prorettype where p.proname = $1 and p.pronamespace = 'public'::regnamespace", [name])).rows[0]);
    if (!k) throw new Error("Could not find the function " + name);
    const keys = Object.keys(args), vals = keys.map((x) => args[x]);
    const call = `public.${id(name)}(${keys.map((x, i) => `${id(x)} => $${i + 1}`).join(", ")})`;
    const { rows } = await tx.query(k.many || k.row ? `select to_jsonb(x) as r from ${call} x` : `select to_jsonb(${call}) as r`, vals);
    return k.many ? rows.map((x) => x.r) : rows[0]?.r ?? null;
  });

  // ---------- sign-in ----------
  let listen = () => {};
  const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("practice" + s)))].map((b) => b.toString(16)).join("");
  const auth = {
    async signUp({ email, password }) {
      try {
        const { rows } = await (await ready).query("insert into auth.users(email, pass) values ($1, $2) returning id, email", [email.toLowerCase(), await hash(password)]);
        ls.set(rows[0]);
        return { data: { session: {}, user: rows[0] }, error: null };
      } catch (e) { return { data: {}, error: { message: /duplicate/.test(e.message) ? "User already registered" : e.message } }; }
    },
    async signInWithPassword({ email, password }) {
      const { rows } = await (await ready).query("select id, email from auth.users where email = $1 and pass = $2", [email.toLowerCase(), await hash(password)]);
      if (!rows.length) return { data: {}, error: { message: "Invalid login credentials" } };
      ls.set(rows[0]);
      return { data: { user: rows[0] }, error: null };
    },
    async getUser() { return { data: { user: ls.get() } }; },
    async signOut() { ls.set(null); listen("SIGNED_OUT"); return { error: null }; },
    onAuthStateChange(fn) { listen = fn; },
  };
  const files = {};
  const storage = { from: () => ({
    async upload(path, blob) { files[path] = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); }); return { error: null }; },
    getPublicUrl: (path) => ({ data: { publicUrl: files[path] } }),
  }) };
  window.supabase = { createClient: () => ({ from: (t) => new Query(t), rpc, auth, storage }) };
})();
