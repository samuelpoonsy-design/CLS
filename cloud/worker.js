/* 時空掌舵人 · 課堂後端。靜態頁面由 Cloudflare 直接提供，只有找不到檔案的請求（即 /api/*）才會來到這裏。 */
const MAX_BODY = 400_000;
const DAY = 86_400_000;
const SESSION_MS = 12 * 3_600_000;
const COOKIE = '__Host-tsTeacher';
/* 各版本的卷數，須與遊戲的 editions 一致（build.mjs 會核對） */
const EDITIONS = { j: 4, s6: 6, a9: 9, b9: 9, s: 5, aj: 8, as: 8, old: 5 };
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 不用 I L O 0 1，免得抄錯

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith('/api/')) return new Response('Not found', { status: 404 });
    try {
      return await route(request, env, path.slice(5));
    } catch (e) {
      if (e instanceof Reply) return e.response;
      console.error(JSON.stringify({ at: path.split('/')[2], error: String(e && e.message) }));
      return json({ error: 'server' }, 500);
    }
  },
  /* 每日清除已到期的課堂 */
  async scheduled(event, env) {
    const old = 'SELECT code FROM classes WHERE ends < ?1';
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM students WHERE code IN (${old})`).bind(event.scheduledTime),
      env.DB.prepare('DELETE FROM classes WHERE ends < ?1').bind(event.scheduledTime),
    ]);
  },
};

class Reply extends Error {
  constructor(status, error, extra) { super(error); this.response = json({ error, ...extra }, status); }
}
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });

async function route(request, env, path) {
  const method = request.method, parts = path.split('/');
  if (method !== 'GET' && request.headers.get('origin') !== new URL(request.url).origin) throw new Reply(403, 'origin');
  if (path === 'ping' && method === 'GET') return json({ ok: true });
  if (path === 'join' && method === 'POST') return join(request, env);
  if (path === 'me' && method === 'GET') return me(request, env);
  if (path === 'save' && method === 'POST') return save(request, env);
  if (parts[0] === 't') return teacher(request, env, method, parts.slice(1));
  throw new Reply(404, 'not_found');
}

/* ---------- 共用 ---------- */
async function readBody(request) {
  const reader = request.body && request.body.getReader();
  if (!reader) throw new Reply(400, 'body');
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BODY) { await reader.cancel(); throw new Reply(413, 'too_big'); }
    chunks.push(value);
  }
  try {
    const d = JSON.parse(await new Blob(chunks).text());
    if (d && typeof d === 'object' && !Array.isArray(d)) return d;
  } catch { /* 下面一併回覆 */ }
  throw new Reply(400, 'body');
}
const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const randomHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async text => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
async function mac(env, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(env.APP_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
/* 兩邊先雜湊成同一長度，再作固定時間比較 */
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest('SHA-256', enc.encode(String(v)))));
  return crypto.subtle.timingSafeEqual(x, y);
}
async function limit(binding, request, name) {
  const { success } = await binding.limit({ key: `${name}:${request.headers.get('cf-connecting-ip') || ''}` });
  if (!success) throw new Reply(429, 'slow_down');
}
const parse = (text, fallback) => { try { return JSON.parse(text) ?? fallback; } catch { return fallback; } };

/* ---------- 學生 ---------- */
const cleanCode = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const publicClass = c => ({ code: c.code, name: c.name, edition: c.edition, goal: c.goal, due: c.due, ends: c.ends });
const token = (env, s) => mac(env, `student|${s.code}|${s.sid}|${s.nonce}`);

async function join(request, env) {
  await limit(env.JOIN_LIMIT, request, 'join');
  const b = await readBody(request);
  const code = cleanCode(b.code), sid = Number(b.sid), pin = String(b.pin || '');
  const cls = code.length === 6 && await env.DB.prepare('SELECT * FROM classes WHERE code = ?1').bind(code).first();
  if (!cls || cls.ends < Date.now()) throw new Reply(404, 'no_class');
  if (!Number.isInteger(sid) || sid < 1 || sid > cls.size) throw new Reply(400, 'bad_sid', { size: cls.size });
  if (!/^\d{4}$/.test(pin)) throw new Reply(400, 'bad_pin');
  const now = Date.now(), pinHash = await mac(env, `pin|${code}|${sid}|${pin}`);
  const made = await env.DB.prepare('INSERT INTO students (code, sid, pin, nonce, created, seen) VALUES (?1, ?2, ?3, ?4, ?5, ?5) ON CONFLICT DO NOTHING')
    .bind(code, sid, pinHash, randomHex(8), now).run();
  const s = await env.DB.prepare('SELECT * FROM students WHERE code = ?1 AND sid = ?2').bind(code, sid).first();
  if (s.locked > now) throw new Reply(423, 'locked', { minutes: Math.ceil((s.locked - now) / 60000) });
  if (s.pin === '') {
    const set = await env.DB.prepare("UPDATE students SET pin = ?3, fails = 0 WHERE code = ?1 AND sid = ?2 AND pin = ''").bind(code, sid, pinHash).run();
    if (!set.meta.changes) throw new Reply(409, 'wrong_pin');
  } else if (!await same(s.pin, pinHash)) {
    /* 連錯 5 次鎖 15 分鐘，防止同學逐個密碼試 */
    await env.DB.prepare('UPDATE students SET locked = CASE WHEN fails >= 4 THEN ?3 ELSE 0 END, fails = CASE WHEN fails >= 4 THEN 0 ELSE fails + 1 END WHERE code = ?1 AND sid = ?2')
      .bind(code, sid, now + 15 * 60000).run();
    throw new Reply(401, 'wrong_pin');
  } else if (s.fails) {
    await env.DB.prepare('UPDATE students SET fails = 0 WHERE code = ?1 AND sid = ?2').bind(code, sid).run();
  }
  return json({ token: await token(env, s), isNew: made.meta.changes > 0, cls: publicClass(cls), eras: parse(s.eras, []), rev: s.rev, save: s.save });
}

/* 以「代碼.學號.簽名」識別已登入的裝置 */
async function student(request, env) {
  const [code, sid, sign] = (request.headers.get('authorization') || '').replace(/^Bearer /, '').split('.');
  const row = code && await env.DB.prepare(
    'SELECT s.*, c.name, c.edition, c.goal, c.due, c.ends FROM students s JOIN classes c ON c.code = s.code WHERE s.code = ?1 AND s.sid = ?2')
    .bind(code, Number(sid) || 0).first();
  if (!row || row.ends < Date.now() || !await same(sign, await token(env, row))) throw new Reply(401, 'signed_out');
  return row;
}
async function me(request, env) {
  const s = await student(request, env);
  const have = Number(new URL(request.url).searchParams.get('rev'));
  return json({ cls: publicClass(s), eras: parse(s.eras, []), rev: s.rev, dev: s.dev, save: have === s.rev ? null : s.save });
}

async function save(request, env) {
  const s = await student(request, env);
  const b = await readBody(request);
  const text = String(b.save || ''), dev = String(b.dev || '').slice(0, 32), run = String(b.run || '').slice(0, 32);
  if (!/^(z:[A-Za-z0-9+/=]+|\{)/.test(text) || !dev) throw new Reply(400, 'body');
  const now = Date.now(), base = Number(b.rev) || 0, n = EDITIONS[s.edition], next = cleanResult(b.result, n);
  const prev = parse(s.result, null);
  /* 重玩時保留已有的功課紀錄，直到新一輪走得更遠；完成終卷後不再改動 */
  const keep = prev && s.run !== run && (prev.pos[0] >= n + 2 || rank(prev) >= rank(next));
  const eras = parse(s.eras, []);
  for (let i = 0; i <= n; i++) eras[i] = eras[i] || (i < next.done ? now : 0);
  const done = await env.DB.prepare(
    `UPDATE students SET rev = rev + 1, dev = ?3, save = ?4, run = ?5, result = ?6, eras = ?7, seen = ?8
     WHERE code = ?1 AND sid = ?2 AND nonce = ?9 AND (rev = ?10 OR dev = ?3) RETURNING rev`)
    .bind(s.code, s.sid, dev, text, keep ? s.run : run, JSON.stringify(keep ? prev : next), JSON.stringify(eras), now, s.nonce, base).first();
  if (!done) {
    const cur = await env.DB.prepare('SELECT rev, save FROM students WHERE code = ?1 AND sid = ?2').bind(s.code, s.sid).first();
    throw new Reply(409, 'newer', { rev: cur ? cur.rev : 0, save: cur ? cur.save : '' });
  }
  return json({ rev: done.rev, eras, cls: publicClass(s) });
}
const rank = r => r.pos[0] * 1000 + r.pos[1] * 10 + r.pos[2];

/* 學生端送來的成績只接受固定格式，其他內容一律丟棄 */
function cleanResult(r, n) {
  r = r && typeof r === 'object' ? r : {};
  const str = (v, re) => (typeof v === 'string' && re.test(v) ? v : '');
  const list = (v, len, f) => Array.from({ length: len }, (_, i) => f(Array.isArray(v) ? v[i] : undefined));
  const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
  return {
    pos: [int(r.pos?.[0], 0, n + 2, 0), int(r.pos?.[1], 0, 9, 0), int(r.pos?.[2], 0, 5, 0)],
    done: int(r.done, 0, n + 1, 0),
    ch: list(r.ch, n, v => str(v, /^[ABC-]{5}$/) || '-----'),
    e: list(r.e, n, v => str(v, /^[01-]{5}$/) || '-----'),
    q: str(r.q, new RegExp(`^[01-]{${n}}$`)) || '-'.repeat(n),
    r: list(r.r, n, v => str(v, /^[01]{0,6}$/)),
    p: str(r.p, new RegExp(`^[01]{0,${n}}$`)),
    t: str(r.t, new RegExp(`^[01]{0,${n}}$`)),
    /* 資料題：學生寫的文字與自評要點數目 */
    d: list(r.d, n, v => (v && typeof v.a === 'string' ? { a: v.a.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 300), k: int(v.k, 0, 9, 0) } : null)),
    m: list(r.m, 4, v => int(v, 0, 100, 50)),
    w: list(r.w, n, v => int(v, 0, 100, null)),
  };
}

/* ---------- 老師 ---------- */
const setting = async (env, k) => (await env.DB.prepare('SELECT v FROM settings WHERE k = ?1').bind(k).first())?.v || '';
const put = (env, k, v) => env.DB.prepare('INSERT INTO settings (k, v) VALUES (?1, ?2) ON CONFLICT (k) DO UPDATE SET v = ?2').bind(k, v);
const cookie = (value, age) => ({ 'set-cookie': `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict` });

async function newSession(env, pw) {
  const exp = Date.now() + SESSION_MS;
  return cookie(`${exp}.${await mac(env, `teacher|${exp}|${pw}`)}`, SESSION_MS / 1000);
}
async function signedIn(request, env, pw) {
  const raw = (request.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  const [exp, sign] = raw ? raw.slice(COOKIE.length + 1).split('.') : [];
  return !!pw && Number(exp) > Date.now() && same(sign, await mac(env, `teacher|${exp}|${pw}`));
}
/* 瀏覽器先用 PBKDF2 處理密碼，伺服器只會收到及儲存其雜湊，從來見不到密碼本身 */
const isKey = v => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);

async function teacher(request, env, method, [a, code, kid, sid, act]) {
  const pw = await setting(env, 'pw');
  if (a === 'state' && method === 'GET') {
    let salt = await setting(env, 'salt');
    if (!salt) { await env.DB.prepare("INSERT INTO settings (k, v) VALUES ('salt', ?1) ON CONFLICT DO NOTHING").bind(randomHex(16)).run(); salt = await setting(env, 'salt'); }
    return json({ ready: !!pw, setup: !!await setting(env, 'setup'), salt, in: await signedIn(request, env, pw) });
  }
  if (a === 'setup' && method === 'POST') {
    await limit(env.LOGIN_LIMIT, request, 'setup');
    const b = await readBody(request), want = await setting(env, 'setup');
    if (!want || !await same(want, await sha(String(b.code || '').trim()))) throw new Reply(401, 'wrong_setup');
    if (!isKey(b.key)) throw new Reply(400, 'body');
    const hash = await sha(b.key);
    /* 設定碼只可用一次 */
    const used = await env.DB.prepare("DELETE FROM settings WHERE k = 'setup' AND v = ?1").bind(want).run();
    if (!used.meta.changes) throw new Reply(401, 'wrong_setup');
    await put(env, 'pw', hash).run();
    return json({ ok: true }, 200, await newSession(env, hash));
  }
  if (a === 'login' && method === 'POST') {
    await limit(env.LOGIN_LIMIT, request, 'login');
    const b = await readBody(request);
    if (!pw || !isKey(b.key) || !await same(pw, await sha(b.key))) throw new Reply(401, 'wrong_password');
    return json({ ok: true }, 200, await newSession(env, pw));
  }
  if (a === 'logout' && method === 'POST') return json({ ok: true }, 200, cookie('', 0));

  if (!await signedIn(request, env, pw)) throw new Reply(401, 'signed_out');

  if (a === 'password' && method === 'POST') {
    await limit(env.LOGIN_LIMIT, request, 'password');
    const b = await readBody(request);
    if (!isKey(b.old) || !await same(pw, await sha(b.old))) throw new Reply(401, 'wrong_password');
    if (!isKey(b.key)) throw new Reply(400, 'body');
    const hash = await sha(b.key);
    await put(env, 'pw', hash).run();
    return json({ ok: true }, 200, await newSession(env, hash));
  }
  if (a !== 'classes') throw new Reply(404, 'not_found');

  if (!code) {
    if (method === 'GET') {
      const { results } = await env.DB.prepare('SELECT c.*, COUNT(s.sid) AS joined FROM classes c LEFT JOIN students s ON s.code = c.code GROUP BY c.code ORDER BY c.created DESC').all();
      return json({ classes: results });
    }
    if (method === 'POST') {
      const b = await readBody(request), edition = String(b.edition || '');
      if (!Object.hasOwn(EDITIONS, edition)) throw new Reply(400, 'bad_edition');
      const c = classFields(b, edition);
      for (let i = 0; i < 5; i++) {
        const made = newCode();
        const r = await env.DB.prepare('INSERT INTO classes (code, name, size, goal, due, ends, created, edition) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) ON CONFLICT DO NOTHING')
          .bind(made, c.name, c.size, c.goal, c.due, c.ends, Date.now(), edition).run();
        if (r.meta.changes) return json({ code: made });
      }
      throw new Error('no free class code');
    }
  }
  const cls = await env.DB.prepare('SELECT * FROM classes WHERE code = ?1').bind(cleanCode(code)).first();
  if (!cls) throw new Reply(404, 'no_class');

  if (!kid) {
    if (method === 'GET') {
      const { results } = await env.DB.prepare('SELECT sid, result, eras, created, seen, pin = \'\' AS nopin, locked FROM students WHERE code = ?1 ORDER BY sid').bind(cls.code).all();
      return json({ now: Date.now(), cls, students: results.map(s => ({ ...s, result: parse(s.result, null), eras: parse(s.eras, []) })) });
    }
    if (method === 'POST') {
      const c = classFields(await readBody(request), cls.edition); // 版本開設後不可更改，否則已有的答案對不上題目
      await env.DB.prepare('UPDATE classes SET name = ?2, size = ?3, goal = ?4, due = ?5, ends = ?6 WHERE code = ?1').bind(cls.code, c.name, c.size, c.goal, c.due, c.ends).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await env.DB.batch(['students', 'classes'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE code = ?1`).bind(cls.code)));
      return json({ ok: true });
    }
  }
  if (kid === 'students' && Number(sid)) {
    if (method === 'POST' && act === 'pin') {
      await env.DB.prepare("UPDATE students SET pin = '', nonce = ?3, fails = 0, locked = 0 WHERE code = ?1 AND sid = ?2").bind(cls.code, Number(sid), randomHex(8)).run();
      return json({ ok: true });
    }
    if (method === 'DELETE' && !act) {
      await env.DB.prepare('DELETE FROM students WHERE code = ?1 AND sid = ?2').bind(cls.code, Number(sid)).run();
      return json({ ok: true });
    }
  }
  throw new Reply(404, 'not_found');
}

function newCode() {
  let out = '';
  while (out.length < 6) {
    const b = crypto.getRandomValues(new Uint8Array(1))[0];
    if (b < CODE_CHARS.length * 8) out += CODE_CHARS[b % CODE_CHARS.length];
  }
  return out;
}
/* 日期以香港時間當日 23:59:59 為準 */
const endOfDay = d => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? Date.parse(`${d}T23:59:59+08:00`) : NaN);
function classFields(b, edition) {
  const name = String(b.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
  const size = Number(b.size), goal = Number(b.goal), due = b.due ? endOfDay(b.due) : null, ends = endOfDay(b.ends);
  if (!name) throw new Reply(400, 'bad_name');
  if (!Number.isInteger(size) || size < 1 || size > 60) throw new Reply(400, 'bad_size');
  if (!Number.isInteger(goal) || goal < 1 || goal > EDITIONS[edition] + 1) throw new Reply(400, 'bad_goal');
  if (Number.isNaN(due)) throw new Reply(400, 'bad_due');
  if (!(ends > Date.now()) || ends > Date.now() + 400 * DAY || (due && ends < due)) throw new Reply(400, 'bad_ends');
  return { name, size, goal, due, ends };
}
