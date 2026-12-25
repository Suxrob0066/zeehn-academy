// Zeehn o'quvchilar demo loyihalari: Yetkaz (dastafka), Bozor (market), Zeehn Vazifa (uy vazifalari)
// Alohida baza: env.DEMO_DB (zeehn-demo). Akademiya platformasi bazasiga tegmaydi.
// Barcha yo'llar /api/d/... ostida. Kirish: telefon + parol, token "Authorization: Bearer ..." da.

const J = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const bad = (error, status = 400) => J({ ok: false, error }, status);
const str = (v, n) => String(v ?? "").trim().slice(0, n);
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
const digits = (p) => String(p || "").replace(/\D/g, "");
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const rand = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

async function hashPass(pass, salt) {
  salt = salt || rand(16);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256);
  return salt + ":" + hex(bits);
}

async function me(req, db) {
  const t = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!t) return null;
  return db.prepare("SELECT u.id,u.name,u.phone FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?").bind(t).first();
}

async function newSession(db, user) {
  const token = rand(24);
  await db.prepare("INSERT INTO sessions(token,user_id) VALUES(?,?)").bind(token, user.id).run();
  return J({ ok: true, token, user: { id: user.id, name: user.name, phone: user.phone } });
}

const all = async (st) => (await st.all()).results || [];

export async function handleDemo(req, env, url) {
  const db = env.DEMO_DB;
  if (!db) return bad("no_db", 500);
  const p = url.pathname.replace(/^\/api\/d/, "");
  const m = req.method;
  let body = {};
  if (m === "POST" || m === "PUT") { try { body = await req.json(); } catch { body = {}; } }

  // Vaqtinchalik: demo suratlarini yaratish (kalit bilan). Ishlatib bo'lingach olib tashlanadi.
  if (p === "/aiimg" && m === "POST") {
    if (m === "POST" && body.key !== "80adcfeb3cf105c465dc7398" || !env.AI) return bad("forbidden", 403);
    const out = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt: str(body.prompt, 1500), steps: 8 });
    const bin = Uint8Array.from(atob(out.image), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
  }

  // ---------- kirish ----------
  if (p === "/auth/register" && m === "POST") {
    const phone = digits(body.phone), name = str(body.name, 60), pass = String(body.pass || "");
    if (phone.length < 9) return bad("phone");
    if (name.length < 2) return bad("name");
    if (pass.length < 4) return bad("pass");
    if (await db.prepare("SELECT id FROM users WHERE phone=?").bind(phone).first()) return bad("exists", 409);
    const r = await db.prepare("INSERT INTO users(phone,name,pass) VALUES(?,?,?)").bind(phone, name, await hashPass(pass)).run();
    return newSession(db, { id: r.meta.last_row_id, name, phone });
  }
  if (p === "/auth/login" && m === "POST") {
    const u = await db.prepare("SELECT * FROM users WHERE phone=?").bind(digits(body.phone)).first();
    if (!u) return bad("nouser", 404);
    if ((await hashPass(String(body.pass || ""), u.pass.split(":")[0])) !== u.pass) return bad("wrongpass", 401);
    return newSession(db, u);
  }

  const u = await me(req, db);
  if (!u) return bad("auth", 401);
  if (p === "/me") return J({ ok: true, user: u });
  if (p === "/auth/logout" && m === "POST") {
    await db.prepare("DELETE FROM sessions WHERE token=?").bind((req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")).run();
    return J({ ok: true });
  }

  // ---------- Yetkaz ----------
  if (p === "/y/orders" && m === "POST") {
    const items = Array.isArray(body.items) ? body.items.slice(0, 30).map((i) => ({ n: str(i.n, 60), q: int(i.q, 1, 99), p: int(i.p, 0, 1e7), img: str(i.img, 40) })) : [];
    if (!items.length) return bad("empty");
    const r = await db.prepare("INSERT INTO y_orders(user_id,rest,items,total,addr,note,pay) VALUES(?,?,?,?,?,?,?)")
      .bind(u.id, str(body.rest, 60), JSON.stringify(items), int(body.total, 0, 1e8), str(body.addr, 160), str(body.note, 200), str(body.pay, 20)).run();
    return J({ ok: true, id: r.meta.last_row_id });
  }
  const yq = "SELECT o.*,c.name courier_name,c.phone courier_phone,b.name buyer_name,b.phone buyer_phone FROM y_orders o LEFT JOIN users c ON c.id=o.courier_id JOIN users b ON b.id=o.user_id";
  if (p === "/y/orders" && m === "GET")
    return J({ ok: true, items: await all(db.prepare(yq + " WHERE o.user_id=? ORDER BY o.id DESC LIMIT 50").bind(u.id)) });
  if (p === "/y/courier" && m === "GET")
    return J({ ok: true,
      open: await all(db.prepare(yq + " WHERE o.status=0 ORDER BY o.id DESC LIMIT 30")),
      mine: await all(db.prepare(yq + " WHERE o.courier_id=? ORDER BY o.id DESC LIMIT 50").bind(u.id)) });
  let r = p.match(/^\/y\/orders\/(\d+)\/status$/);
  if (r && m === "POST") {
    const o = await db.prepare("SELECT * FROM y_orders WHERE id=?").bind(r[1]).first();
    if (!o) return bad("notfound", 404);
    const s = int(body.status, -1, 3);
    if (s === -1) { if (o.user_id !== u.id || o.status !== 0) return bad("forbidden", 403); }
    else if (s === 1) { if (o.status !== 0) return bad("taken", 409); }
    else if (o.courier_id !== u.id || s !== o.status + 1) return bad("forbidden", 403);
    await db.prepare("UPDATE y_orders SET status=?,courier_id=COALESCE(courier_id,?),updated_at=datetime('now','+5 hours') WHERE id=?")
      .bind(s, s === 1 ? u.id : null, o.id).run();
    return J({ ok: true });
  }

  // ---------- Bozor ----------
  if (p === "/b/products" && m === "GET")
    return J({ ok: true, items: await all(db.prepare("SELECT p.*,u.name seller FROM b_products p JOIN users u ON u.id=p.seller_id ORDER BY p.id DESC LIMIT 200")),
      ratings: await all(db.prepare("SELECT pid,COUNT(*) n,AVG(rating) avg FROM b_reviews GROUP BY pid")) });
  if (p === "/b/products" && m === "POST") {
    const img = String(body.img || "");
    if (img && (!img.startsWith("data:image/") || img.length > 300000)) return bad("img");
    const name = str(body.name, 80); if (name.length < 2) return bad("name");
    const r2 = await db.prepare("INSERT INTO b_products(seller_id,name,cat,price,disc,descr,img) VALUES(?,?,?,?,?,?,?)")
      .bind(u.id, name, str(body.cat, 20), int(body.price, 1000, 1e9), int(body.disc, 0, 90), str(body.descr, 600), img).run();
    return J({ ok: true, id: r2.meta.last_row_id });
  }
  r = p.match(/^\/b\/products\/(\d+)$/);
  if (r && m === "DELETE") { await db.prepare("DELETE FROM b_products WHERE id=? AND seller_id=?").bind(r[1], u.id).run(); return J({ ok: true }); }
  if (p === "/b/reviews" && m === "GET")
    return J({ ok: true, items: await all(db.prepare("SELECT r.*,u.name FROM b_reviews r JOIN users u ON u.id=r.user_id WHERE pid=? ORDER BY r.id DESC LIMIT 50").bind(str(url.searchParams.get("pid"), 20))) });
  if (p === "/b/reviews" && m === "POST") {
    const text = str(body.body, 500); if (!text) return bad("body");
    await db.prepare("INSERT INTO b_reviews(pid,user_id,rating,body) VALUES(?,?,?,?)").bind(str(body.pid, 20), u.id, int(body.rating, 1, 5), text).run();
    return J({ ok: true });
  }
  if (p === "/b/orders" && m === "POST") {
    const items = Array.isArray(body.items) ? body.items.slice(0, 40).map((i) => ({ pid: str(i.pid, 20), n: str(i.n, 80), q: int(i.q, 1, 99), p: int(i.p, 0, 1e9), sz: str(i.sz, 8), seller: int(i.seller, 0, 1e9) })) : [];
    if (!items.length) return bad("empty");
    const r2 = await db.prepare("INSERT INTO b_orders(user_id,items,total,dl,pt,pay) VALUES(?,?,?,?,?,?)")
      .bind(u.id, JSON.stringify(items), int(body.total, 0, 1e10), str(body.dl, 30), str(body.pt, 120), str(body.pay, 30)).run();
    return J({ ok: true, id: r2.meta.last_row_id });
  }
  if (p === "/b/orders" && m === "GET")
    return J({ ok: true, items: await all(db.prepare("SELECT * FROM b_orders WHERE user_id=? ORDER BY id DESC LIMIT 50").bind(u.id)) });
  if (p === "/b/sales" && m === "GET")
    return J({ ok: true, items: await all(db.prepare("SELECT o.*,u.name buyer FROM b_orders o JOIN users u ON u.id=o.user_id WHERE o.items LIKE ? ORDER BY o.id DESC LIMIT 50").bind(`%"seller":${u.id}}%`)) });
  r = p.match(/^\/b\/orders\/(\d+)\/status$/);
  if (r && m === "POST") {
    const o = await db.prepare("SELECT * FROM b_orders WHERE id=?").bind(r[1]).first();
    if (!o || !o.items.includes(`"seller":${u.id}}`)) return bad("forbidden", 403);
    await db.prepare("UPDATE b_orders SET status=? WHERE id=?").bind(int(body.status, 0, 3), o.id).run();
    return J({ ok: true });
  }

  // ---------- Zeehn Vazifa ----------
  const isTeacher = async (gid) => !!(await db.prepare("SELECT id FROM v_groups WHERE id=? AND teacher_id=?").bind(gid, u.id).first());
  const isMember = async (gid) => !!(await db.prepare("SELECT 1 FROM v_members WHERE group_id=? AND user_id=?").bind(gid, u.id).first());
  if (p === "/v/home" && m === "GET")
    return J({ ok: true,
      teaching: await all(db.prepare("SELECT g.*,(SELECT COUNT(*) FROM v_members WHERE group_id=g.id) students,(SELECT COUNT(*) FROM v_tasks WHERE group_id=g.id) tasks,(SELECT COUNT(*) FROM v_subs s JOIN v_tasks t ON t.id=s.task_id WHERE t.group_id=g.id AND s.grade IS NULL) unchecked FROM v_groups g WHERE teacher_id=? ORDER BY id DESC").bind(u.id)),
      member: await all(db.prepare("SELECT g.*,t.name teacher,(SELECT COUNT(*) FROM v_tasks x WHERE x.group_id=g.id AND NOT EXISTS(SELECT 1 FROM v_subs s WHERE s.task_id=x.id AND s.user_id=?)) open FROM v_members m JOIN v_groups g ON g.id=m.group_id JOIN users t ON t.id=g.teacher_id WHERE m.user_id=? ORDER BY g.id DESC").bind(u.id, u.id)) });
  if (p === "/v/groups" && m === "POST") {
    const name = str(body.name, 60); if (name.length < 2) return bad("name");
    let code; for (let i = 0; i < 5; i++) { code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)); if (!(await db.prepare("SELECT 1 FROM v_groups WHERE code=?").bind(code).first())) break; }
    const r2 = await db.prepare("INSERT INTO v_groups(name,code,teacher_id) VALUES(?,?,?)").bind(name, code, u.id).run();
    return J({ ok: true, id: r2.meta.last_row_id, code });
  }
  if (p === "/v/join" && m === "POST") {
    const g = await db.prepare("SELECT * FROM v_groups WHERE code=?").bind(digits(body.code)).first();
    if (!g) return bad("nocode", 404);
    if (g.teacher_id === u.id) return bad("own");
    await db.prepare("INSERT OR IGNORE INTO v_members(group_id,user_id) VALUES(?,?)").bind(g.id, u.id).run();
    return J({ ok: true, id: g.id, name: g.name });
  }
  r = p.match(/^\/v\/groups\/(\d+)$/);
  if (r && m === "GET") {
    const gid = +r[1], t = await isTeacher(gid);
    if (!t && !(await isMember(gid))) return bad("forbidden", 403);
    const g = await db.prepare("SELECT g.*,u.name teacher FROM v_groups g JOIN users u ON u.id=g.teacher_id WHERE g.id=?").bind(gid).first();
    const tasks = await all(db.prepare("SELECT t.*,(SELECT COUNT(*) FROM v_subs s WHERE s.task_id=t.id) subs,(SELECT COUNT(*) FROM v_subs s WHERE s.task_id=t.id AND s.grade IS NULL) unchecked,(SELECT grade FROM v_subs s WHERE s.task_id=t.id AND s.user_id=?) my_grade,(SELECT COUNT(*) FROM v_subs s WHERE s.task_id=t.id AND s.user_id=?) my_sub FROM v_tasks t WHERE group_id=? ORDER BY t.id DESC").bind(u.id, u.id, gid));
    const members = await all(db.prepare("SELECT u.id,u.name,u.phone,m.joined_at,(SELECT COUNT(*) FROM v_subs s JOIN v_tasks t ON t.id=s.task_id WHERE t.group_id=? AND s.user_id=u.id) done,(SELECT COALESCE(SUM(CAST(s.grade AS REAL)*10/t.max),0) FROM v_subs s JOIN v_tasks t ON t.id=s.task_id WHERE t.group_id=? AND s.user_id=u.id AND s.grade IS NOT NULL) points FROM v_members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? ORDER BY points DESC,u.name").bind(gid, gid, gid));
    return J({ ok: true, teacher: t, group: g, tasks, members: members.map((x) => (t || x.id === u.id ? x : { ...x, phone: "" })) });
  }
  if (r && m === "DELETE") {
    if (!(await isTeacher(+r[1]))) return bad("forbidden", 403);
    await db.batch([db.prepare("DELETE FROM v_subs WHERE task_id IN (SELECT id FROM v_tasks WHERE group_id=?)").bind(r[1]), db.prepare("DELETE FROM v_tasks WHERE group_id=?").bind(r[1]), db.prepare("DELETE FROM v_members WHERE group_id=?").bind(r[1]), db.prepare("DELETE FROM v_groups WHERE id=?").bind(r[1])]);
    return J({ ok: true });
  }
  r = p.match(/^\/v\/groups\/(\d+)\/members\/(\d+)$/);
  if (r && m === "DELETE") {
    if (!(await isTeacher(+r[1])) && +r[2] !== u.id) return bad("forbidden", 403);
    await db.prepare("DELETE FROM v_members WHERE group_id=? AND user_id=?").bind(r[1], r[2]).run();
    return J({ ok: true });
  }
  r = p.match(/^\/v\/groups\/(\d+)\/tasks$/);
  if (r && m === "POST") {
    if (!(await isTeacher(+r[1]))) return bad("forbidden", 403);
    const title = str(body.title, 120); if (title.length < 2) return bad("title");
    const r2 = await db.prepare("INSERT INTO v_tasks(group_id,title,body,due,max) VALUES(?,?,?,?,?)").bind(r[1], title, str(body.body, 3000), str(body.due, 10), int(body.max, 1, 100)).run();
    return J({ ok: true, id: r2.meta.last_row_id });
  }
  r = p.match(/^\/v\/tasks\/(\d+)$/);
  if (r) {
    const task = await db.prepare("SELECT * FROM v_tasks WHERE id=?").bind(r[1]).first();
    if (!task) return bad("notfound", 404);
    const t = await isTeacher(task.group_id);
    if (m === "DELETE") {
      if (!t) return bad("forbidden", 403);
      await db.batch([db.prepare("DELETE FROM v_subs WHERE task_id=?").bind(task.id), db.prepare("DELETE FROM v_tasks WHERE id=?").bind(task.id)]);
      return J({ ok: true });
    }
    if (!t && !(await isMember(task.group_id))) return bad("forbidden", 403);
    if (t) {
      const subs = await all(db.prepare("SELECT s.*,u.name FROM v_subs s JOIN users u ON u.id=s.user_id WHERE task_id=? ORDER BY s.submitted_at DESC").bind(task.id));
      const members = await all(db.prepare("SELECT u.id,u.name FROM v_members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? ORDER BY u.name").bind(task.group_id));
      return J({ ok: true, teacher: true, task, subs, members });
    }
    return J({ ok: true, teacher: false, task, sub: await db.prepare("SELECT * FROM v_subs WHERE task_id=? AND user_id=?").bind(task.id, u.id).first() });
  }
  r = p.match(/^\/v\/tasks\/(\d+)\/submit$/);
  if (r && m === "POST") {
    const task = await db.prepare("SELECT * FROM v_tasks WHERE id=?").bind(r[1]).first();
    if (!task || !(await isMember(task.group_id))) return bad("forbidden", 403);
    const old = await db.prepare("SELECT * FROM v_subs WHERE task_id=? AND user_id=?").bind(task.id, u.id).first();
    if (old && old.grade != null) return bad("graded", 409);
    const text = str(body.body, 5000); if (!text) return bad("body");
    await db.prepare("INSERT INTO v_subs(task_id,user_id,body,file) VALUES(?,?,?,?) ON CONFLICT(task_id,user_id) DO UPDATE SET body=excluded.body,file=excluded.file,submitted_at=datetime('now','+5 hours')")
      .bind(task.id, u.id, text, str(body.file, 120)).run();
    return J({ ok: true });
  }
  r = p.match(/^\/v\/subs\/(\d+)\/grade$/);
  if (r && m === "POST") {
    const s = await db.prepare("SELECT s.*,t.group_id,t.max FROM v_subs s JOIN v_tasks t ON t.id=s.task_id WHERE s.id=?").bind(r[1]).first();
    if (!s || !(await isTeacher(s.group_id))) return bad("forbidden", 403);
    await db.prepare("UPDATE v_subs SET grade=?,comment=?,graded_at=datetime('now','+5 hours') WHERE id=?").bind(int(body.grade, 0, s.max), str(body.comment, 500), s.id).run();
    return J({ ok: true });
  }

  return bad("notfound", 404);
}
