/* 老師頁面：登入、課堂設定、功課進度、學習分析、匯出成績 */
const app = document.getElementById('app'), box = document.getElementById('box');
const NUM = '一二三四五六七八九';
/* 開設課堂時可選的版本；old 只為舊課堂保留 */
const OFFER = ['j', 's6', 'a9', 'b9'];
const goalText = (id, g) => { const n = QUIZ.editions[id].ids.length; return g > n ? `全部${NUM[n - 1]}卷＋終卷後測` : g === 1 ? '卷一' : `卷一至卷${NUM[g - 1]}`; };
/* 按課堂版本排好各卷題目 */
const routes = {};
function route(id = current.edition) {
  const e = QUIZ.editions[id];
  return routes[id] ||= { ...e, eras: e.ids.map((m, i) => ({ juan: '卷' + NUM[i], ...QUIZ.eras[m], ...QUIZ.levels[e.level][m] })) };
}
const STATUS = { none: '未開始', doing: '進行中', late: '逾期未完成', done: '已完成' };
let salt = '', classes = [], current = null, data = null, filter = '', timer = 0;

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const hkDate = (t, o) => new Date(t).toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false, ...o });
const day = t => hkDate(t, { year: 'numeric', month: 'numeric', day: 'numeric' });
const time = t => hkDate(t, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const isoDay = t => new Date(t + 8 * 3600000).toISOString().slice(0, 10);
const pct = (a, b) => (b ? Math.round(100 * a / b) : 0);
const ones = s => [...s].filter(c => c === '1').length;

async function api(path, body, method) {
  const res = await fetch('/api/t/' + path, { method: method || (body ? 'POST' : 'GET'), cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const d = await res.json();
  if (!res.ok) {
    if (d.error === 'signed_out') { stop(); start(); }
    throw Object.assign(new Error(MESSAGES[d.error] || '操作未能完成，請稍後再試。'), { code: d.error });
  }
  return d;
}
const MESSAGES = {
  wrong_password: '密碼不對。', wrong_setup: '設定碼不對，或已經用過。', slow_down: '嘗試太頻密，請一分鐘後再試。', signed_out: '登入已過期，請重新登入。',
  bad_name: '請輸入班別名稱。', bad_edition: '請選擇版本。', bad_goal: '功課範圍不正確。', bad_size: '最大學號應為 1 至 60。', bad_due: '截止日期不正確。', bad_ends: '資料刪除日期要在今日之後、400 日之內，並且不早於截止日期。', no_class: '這個課堂已不存在。',
};
/* 密碼在瀏覽器內先經 PBKDF2 處理，不會直接送出 */
async function stretch(password) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 600000 }, key, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}
/* 表單共用：提交時停用按鈕，錯誤顯示在表單內 */
function onForm(form, run) {
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('.main'), err = form.querySelector('.err');
    btn.disabled = true; err.textContent = '';
    try { await run(Object.fromEntries(new FormData(form))); } catch (x) { err.textContent = x.code || x.own ? x.message : '連線失敗，請稍後再試。'; }
    btn.disabled = false;
  });
}
const own = text => Object.assign(new Error(text), { own: true });
function checkNew(a, b) {
  if (a.length < 10) throw own('密碼最少要 10 個字元。');
  if (a !== b) throw own('兩次輸入的密碼不同。');
}

async function start() {
  let s;
  try { s = await api('state'); } catch { app.innerHTML = '<p class="err">未能連線，請重新整理頁面。</p>'; return; }
  salt = s.salt;
  document.querySelectorAll('.in').forEach(b => { b.hidden = !s.in; });
  if (s.in) return loadClasses();
  const setup = s.setup && (!s.ready || location.hash === '#setup');
  app.innerHTML = `<form class="card narrow"><h3>${setup ? '首次設定' : '老師登入'}</h3>
    ${setup ? '<label>一次性設定碼<input name="code" autocomplete="off" required></label><label>自訂密碼（最少 10 個字元）<input name="pw" type="password" autocomplete="new-password" required></label><label>再輸入一次<input name="pw2" type="password" autocomplete="new-password" required></label>'
      : s.ready ? '<label>密碼<input name="pw" type="password" autocomplete="current-password" required></label>' : '<p>尚未開放設定。</p>'}
    <p class="err" role="alert"></p><div class="row end">${setup || s.ready ? `<button class="main">${setup ? '完成設定' : '登入'}</button>` : ''}</div></form>`;
  if (!setup && !s.ready) return;
  onForm(app.querySelector('form'), async f => {
    if (setup) { checkNew(f.pw, f.pw2); await api('setup', { code: f.code, key: await stretch(f.pw) }); history.replaceState(null, '', location.pathname); }
    else await api('login', { key: await stretch(f.pw) });
    await start();
  });
  app.querySelector('input').focus();
}
function stop() { clearInterval(timer); timer = 0; data = null; endShow(); }

async function loadClasses(pick) {
  classes = (await api('classes')).classes;
  current = classes.find(c => c.code === (pick || current?.code)) || classes[0] || null;
  data = null;
  render();
  if (current) await refresh();
  clearInterval(timer);
  timer = setInterval(() => { if (!document.hidden && !box.open && current) refresh().catch(() => {}); }, 30000);
}
async function refresh() {
  const code = current.code, d = await api('classes/' + code);
  if (current?.code !== code) return;
  const open = new Set([...app.querySelectorAll('details[open]')].map(x => x.dataset.k));
  data = d; current = d.cls;
  render();
  app.querySelectorAll('details').forEach(x => { if (open.has(x.dataset.k)) x.open = true; });
  if (show && document.activeElement?.tagName !== 'SELECT') renderShow();   /* 正在選題時不打斷 */
}

/* 每個學號一行，未加入的亦列出 */
function rows() {
  const { cls, students, now } = data, by = new Map(students.map(s => [s.sid, s]));
  const ids = new Set([...Array.from({ length: cls.size }, (_, i) => i + 1), ...by.keys()]);
  return [...ids].sort((a, b) => a - b).map(sid => {
    const s = by.get(sid), r = s?.result, at = s?.eras[cls.goal - 1] || 0, past = cls.due && now > cls.due;
    const status = at ? 'done' : past ? 'late' : r ? 'doing' : 'none';
    return { sid, s, r, at, status, makeup: !!(at && cls.due && at > cls.due) };
  });
}
function where(r) {
  if (!r) return '—';
  const [stop, step, n] = r.pos, N = route().eras.length;
  if (stop === N + 2) return '全部完成';
  if (stop === N + 1) return '終卷';
  return `卷${NUM[stop - 1]} · ${step === 2 ? `抉擇 ${n}` : ['情境', '史料題', '', '結算', '資料題', '回顧題', '眾生篇'][step]}`;
}
const score = (s, n) => (s && s.length === n ? `${ones(s)}/${n}` : '—');
function evidence(r) { const a = r.e.join('').replace(/-/g, ''); return a ? `${pct(ones(a), a.length)}%` : '—'; }

function render() {
  const tabs = `<div class="tabs">${classes.map(c => `<button data-act="pick" data-code="${esc(c.code)}" aria-pressed="${c.code === current?.code}">${esc(c.name)}</button>`).join('')}<button data-act="new">＋ 新課堂</button></div>`;
  if (!current) { app.innerHTML = tabs + '<div class="card"><h3>開設第一個課堂</h3><p>按「＋ 新課堂」，便會得到一個 6 位代碼。把代碼或連結發給學生，他們在家打開遊戲後輸入代碼和學號，這裏就會顯示功課進度。</p></div>'; return; }
  const c = current;
  let html = tabs + `<div class="card top"><div><div class="hint">課堂代碼</div><div class="code">${esc(c.code)}</div></div>
    <div><b>${esc(c.name)}</b> · ${route().name}<br>功課：${goalText(c.edition, c.goal)}<br>${c.due ? `截止：${day(c.due)}` : '沒有截止日期'}<div class="hint">全班資料會在 ${day(c.ends)} 後自動刪除</div></div>
    <div class="row"><button class="main" data-act="link">複製學生連結</button><button data-act="show" ${data ? '' : 'disabled'}>投影討論</button><button data-act="edit">設定</button><button data-act="csv" ${data ? '' : 'disabled'}>匯出成績</button></div></div>`;
  if (!data) { app.innerHTML = html + '<p class="hint">載入中……</p>'; return; }
  const all = rows(), N = route().eras.length, count = k => all.filter(x => x.status === k).length;
  html += `<div class="tiles">${['none', 'doing', 'late', 'done'].map(k => `<button class="tile t-${k}" data-act="filter" data-k="${k}" aria-pressed="${filter === k}"><b>${count(k)}</b>${STATUS[k]}</button>`).join('')}</div>`;
  const shown = all.filter(x => !filter || x.status === filter);
  html += `<div class="scroll"><table><thead><tr><th>學號</th><th>狀態</th><th>進度</th><th>現在位置</th><th>最後上線</th><th>前測 → 後測</th><th>依據吻合</th><th></th></tr></thead><tbody>${shown.map(x => `
    <tr><td class="n">${x.sid}</td><td><span class="tag ${x.status}">${STATUS[x.status]}</span>${x.makeup ? ' <span class="hint">補交</span>' : ''}</td>
    <td class="dots">${route().eras.map((e, i) => `<i class="${x.s?.eras[i] ? 'on' : x.r && x.r.pos[0] === i + 1 ? 'now' : ''}" title="${e.juan} · ${e.title}"></i>`).join('')}</td>
    <td>${x.s && !x.r ? '已加入，未開始' : where(x.r)}</td><td class="n">${x.s ? time(x.s.seen) : '—'}</td>
    <td class="n">${x.r ? `${score(x.r.p, N)} → ${score(x.r.t, N)}` : '—'}</td><td class="n">${x.r ? evidence(x.r) : '—'}</td>
    <td>${x.s ? `<button class="text" data-act="pin" data-sid="${x.sid}">${x.s.nopin ? '已重設' : '重設密碼'}</button><button class="text danger" data-act="del" data-sid="${x.sid}">刪除</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8">沒有學生屬於這一類。</td></tr>'}</tbody></table></div>
    <p class="hint">每 30 秒自動更新。成績由學生的瀏覽器計算後送出，適合用來跟進學習，不宜作正式考核分數。</p>`;
  const played = all.filter(x => x.r);
  app.innerHTML = html + learning(played.map(x => x.r)) + written(played);
}

/* 每個抉擇的選擇分佈；split 越大，分歧越大 */
function tally(rs) {
  return route().eras.flatMap((e, ei) => e.rounds.map((r, i) => {
    const picks = rs.map(x => x.ch[ei][i]).filter(x => x !== '-'), counts = r.options.map(o => picks.filter(x => x === o.key).length);
    return { ei, i, r, n: picks.length, counts, split: picks.length > 1 ? 1 - Math.max(...counts) / picks.length : 0 };
  }));
}
const topSplit = list => list.filter(x => x.split > 0).sort((a, b) => b.split - a.split).slice(0, 3);
const bar = (label, p, text) => `<div class="bar"><span>${label}</span><span class="t"><i style="width:${p}%"></i></span><em>${text}</em></div>`;
function learning(rs) {
  if (!rs.length) return '';
  const { eras } = route(), N = eras.length;
  const both = rs.filter(r => r.p.length === N && r.t.length === N), mean = k => (both.reduce((a, r) => a + ones(r[k]), 0) / both.length).toFixed(1);
  const right = (k, i) => pct(both.filter(r => r[k][i] === '1').length, both.length);
  const wrong = eras.flatMap((e, ei) => e.review.map((q, i) => { const a = rs.map(r => r.r[ei][i]).filter(Boolean); return { q, era: e.era, p: pct(a.filter(x => x === '0').length, a.length) }; })).filter(x => x.p).sort((a, b) => b.p - a.p).slice(0, 3);
  const rounds = tally(rs), talk = topSplit(rounds);
  const one = x => `<div class="q"><b>${esc(x.r.label)}</b>${x.r.dilemma ? '（兩難題）' : ''} <button class="text" data-act="show" data-n="${x.ei * 5 + x.i}">投影</button>${x.r.options.map((o, k) => bar(`${esc(o.label)}${o.key === x.r.best ? ' <span class="best">上策</span>' : ''}`, pct(x.counts[k], x.n), `${x.counts[k]} 人 ${pct(x.counts[k], x.n)}%`)).join('')}</div>`;
  return `<h2>學習分析</h2><div class="card">
    <h3>${both.length ? `前測平均 ${mean('p')} → 後測平均 ${mean('t')}（滿分 ${N}，${both.length} 人完成）` : '前後測：未有學生完成終卷'}</h3>
    ${both.length ? eras.map((e, i) => bar(`${e.era} · ${esc(e.test)}`, right('t', i), `${right('p', i)}% → ${right('t', i)}%`)).join('') : ''}
    ${wrong.length ? `<h3 style="margin-top:22px">最多人答錯的回顧題</h3>${wrong.map(x => bar(`${x.era} · ${esc(x.q)}`, x.p, `${x.p}% 答錯`)).join('')}` : ''}
    ${talk.length ? `<h3 style="margin-top:22px">分歧最大，值得課堂討論</h3>${talk.map(one).join('')}` : ''}</div>
    <h2>全部抉擇的選擇分佈</h2><div class="card">${eras.map((e, ei) => `<details data-k="e${ei}"><summary>${e.juan} · ${esc(e.title)}</summary>${rounds.filter(x => x.ei === ei).map(one).join('')}</details>`).join('')}</div>`;
}

/* 資料題：逐卷列出學生寫的答案 */
function written(list) {
  if (!list.length) return '';
  return `<h2>資料題答案</h2><div class="card"><p class="hint">學生用自己的文字作答；「自評」是學生對照參考要點後，認為自己寫到的數目。</p>${route().eras.map((e, i) => {
    const seen = list.filter(x => x.r.d?.[i]), got = seen.filter(x => x.r.d[i].a);
    return `<details data-k="d${i}"><summary>${e.juan} · ${esc(e.title)}（${got.length} 份答案${seen.length > got.length ? `，${seen.length - got.length} 人先看要點` : ''}）</summary>
      <p><b>${esc(e.data.q)}</b></p><p class="hint">資料：${esc(e.data.title)}<br>參考要點：${e.data.pts.map(esc).join('；')}</p>
      ${got.map(x => `<div class="ans"><b>${x.sid} 號</b><p>${esc(x.r.d[i].a)}</p><span class="hint">自評 ${x.r.d[i].k}/${e.data.pts.length}</span></div>`).join('') || '<p class="hint">未有答案。</p>'}</details>`;
  }).join('')}</div>`;
}

/* ---------- 投影模式：題目 → 全班選擇 → 真實歷史 ---------- */
const stage = document.getElementById('show'), behind = [document.querySelector('header'), app];
const STEPS = ['題目', '全班選擇', '真實歷史'];
const ASK = ['你會選哪一個方案？憑甚麼？', '選了不同方案的同學，各自看重甚麼？', '真實歷史與你們的選擇有甚麼異同？為甚麼？'];
let show = null;
/* 方案次序固定打亂，免得上策總在同一位置 */
const mixed = (r, n) => [0, 1, 2].map(i => (i + (n * 5 >> 2)) % 3).map(k => ({ o: r.options[k], k }));
function renderShow() {
  const list = tally(rows().filter(x => x.r).map(x => x.r)), star = topSplit(list), x = list[show.n], { eras } = route(), e = eras[x.ei], { step } = show;
  const focus = stage.contains(document.activeElement) ? document.activeElement.dataset.act : '';
  const opts = mixed(x.r, show.n).map(({ o, k }, i) => {
    const best = step === 2 && o.key === x.r.best, p = pct(x.counts[k], x.n);
    return `<div class="sh-opt${best ? ' best' : ''}"><u>${'甲乙丙'[i]}</u><div><b>${esc(o.label)}</b>${best ? '<span class="sh-tag">上策</span>' : ''}${step === 2 ? '' : `<small>${esc(o.summary)}</small>`}</div>${step && x.n ? `<em>${p}%<small>${x.counts[k]} 人</small></em><i style="width:${p}%"></i>` : ''}</div>`;
  }).join('');
  stage.style.cssText = e.css;
  stage.innerHTML = `<div class="sh-top"><span class="sh-seal">${e.era}</span><div><small>${e.juan} · ${esc(e.title)} · 抉擇 ${x.i + 1}${x.r.dilemma ? ' · 兩難題' : ''}</small><b>${esc(x.r.label)}</b></div><div class="sh-steps">${STEPS.map((s, i) => `<span class="${i === step ? 'on' : ''}">${s}</span>`).join('')}</div></div>
    <div class="sh-main">${step === 2 ? '' : `<p>${esc(x.r.situation)}</p>`}${opts}${step === 1 && !x.n ? '<p>這班未有學生答這一題，可以請同學舉手表決。</p>' : ''}
    ${step === 2 ? `${x.r.dilemma ? '<p>兩難題沒有唯一上策，要看當時哪一方面最弱。</p>' : ''}<div class="sh-hist">${esc(x.r.hist[0])}<cite>${esc(x.r.hist[1])}</cite></div>` : ''}<p class="sh-ask">💬 ${ASK[step]}</p></div>
    <div class="sh-nav"><button data-act="showBack" ${show.n || step ? '' : 'disabled'}>← 上一步</button><button class="go" data-act="showNext" ${show.n === list.length - 1 && step === 2 ? 'disabled' : ''}>${step < 2 ? `顯示${STEPS[step + 1]}` : '下一題'} →</button>
    <select aria-label="選擇題目">${eras.map((g, gi) => `<optgroup label="${g.juan} · ${esc(g.title)}">${list.filter(y => y.ei === gi).map(y => `<option value="${gi * 5 + y.i}" ${gi * 5 + y.i === show.n ? 'selected' : ''}>${star.includes(y) ? '★ ' : ''}${esc(y.r.label)}</option>`).join('')}</optgroup>`).join('')}</select>
    ${star.length ? '<span>★ 全班分歧最大</span>' : ''}<button data-act="showEnd">結束投影</button></div>`;
  if (focus) stage.querySelector(`[data-act=${focus}]:not(:disabled)`)?.focus();
}
function startShow(n) {
  const best = topSplit(tally(rows().filter(x => x.r).map(x => x.r)))[0];
  show = { n: n ?? (best ? best.ei * 5 + best.i : 0), step: 0 };
  stage.hidden = false;
  behind.forEach(x => { x.inert = true; });
  document.body.style.overflow = 'hidden';
  renderShow();
  stage.focus();
  stage.requestFullscreen?.().catch(() => {});   /* 不支援全螢幕的裝置照樣可用 */
}
function endShow() {
  if (!show) return;
  show = null;
  stage.hidden = true; stage.innerHTML = '';
  behind.forEach(x => { x.inert = false; });
  document.body.style.overflow = '';
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  app.querySelector('[data-act=show]')?.focus();
}
function moveShow(d) {
  const at = show.n * 3 + show.step + d;
  if (at < 0 || at >= route().eras.length * 15) return;
  show = { n: Math.floor(at / 3), step: at % 3 };
  renderShow();
  stage.scrollTop = 0;
}
stage.addEventListener('change', e => { show = { n: +e.target.value, step: 0 }; renderShow(); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) endShow(); });
document.addEventListener('keydown', e => {
  if (!show || e.target.tagName === 'SELECT') return;
  if (e.key === 'Escape') endShow();
  else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); moveShow(1); }
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); moveShow(-1); }
});

function classForm(c) {
  const now = Date.now(), y = +isoDay(now).slice(0, 4), aug = `${y}-08-31`, ends = c ? isoDay(c.ends) : isoDay(now) > `${y}-07-15` ? `${y + 1}-08-31` : aug;
  box.innerHTML = `<form><h3>${c ? '課堂設定' : '新課堂'}</h3>
    <div class="two"><label>班別<input name="name" maxlength="12" required placeholder="例如 4A" value="${esc(c?.name)}"></label><label>最大學號<input name="size" type="number" min="1" max="60" required value="${c?.size || 35}"></label></div>
    ${c ? `<p class="hint">版本：${QUIZ.editions[c.edition].name}（開設後不能更改）</p>` : `<label>版本<select name="edition">${OFFER.map(id => `<option value="${id}">${QUIZ.editions[id].name} · ${QUIZ.editions[id].ids.length} 卷（${QUIZ.editions[id].sub}）</option>`).join('')}</select></label>`}
    <label>功課範圍<select name="goal"></select></label>
    <div class="two"><label>截止日期（可留空）<input name="due" type="date" value="${c?.due ? isoDay(c.due) : ''}"></label><label>自動刪除資料日期<input name="ends" type="date" required value="${ends}"></label></div>
    <p class="hint">截止日期以當晚 11:59 為準，之後仍可補交，會標示為「補交」。班別請勿填寫學生姓名。</p><p class="err" role="alert"></p>
    <div class="row end">${c ? '<button type="button" class="text danger" data-act="drop">刪除整個課堂</button>' : ''}<button type="button" data-act="close">取消</button><button class="main">${c ? '儲存' : '開設課堂'}</button></div></form>`;
  const ed = box.querySelector('[name=edition]'), goal = box.querySelector('[name=goal]');
  const goals = pick => { const id = c ? c.edition : ed.value; goal.innerHTML = QUIZ.editions[id].ids.concat('終').map((_, i) => `<option value="${i + 1}" ${pick === i + 1 ? 'selected' : ''}>${goalText(id, i + 1)}</option>`).join(''); };
  goals(c?.goal || 2);
  if (ed) ed.onchange = () => goals(2);
  onForm(box.querySelector('form'), async f => {
    const r = await api(c ? 'classes/' + c.code : 'classes', { ...f, size: +f.size, goal: +f.goal });
    box.close(); filter = '';
    await loadClasses(c ? c.code : r.code);
  });
  box.showModal();
}
function passwordForm() {
  box.innerHTML = `<form><h3>更改密碼</h3><label>現時密碼<input name="old" type="password" autocomplete="current-password" required></label><label>新密碼（最少 10 個字元）<input name="pw" type="password" autocomplete="new-password" required></label><label>再輸入一次<input name="pw2" type="password" autocomplete="new-password" required></label><p class="err" role="alert"></p><div class="row end"><button type="button" data-act="close">取消</button><button class="main">更改</button></div></form>`;
  onForm(box.querySelector('form'), async f => { checkNew(f.pw, f.pw2); await api('password', { old: await stretch(f.old), key: await stretch(f.pw) }); box.close(); });
  box.showModal();
}
function exportCsv() {
  const { eras } = route(), N = eras.length;
  const head = ['班別', '版本', '學號', '狀態', '完成功課時間', '已完成卷數', '現在位置', '最後上線', `前測（${N}）`, `後測（${N}）`, '史料題答對', '史料題已答', '依據吻合', '抉擇已完成', '回顧題答對', '回顧題已答', '法治', '國安', '民生', '文化', ...eras.map(e => `${e.juan}人生福祉`), ...eras.map(e => `${e.juan}資料題`)];
  const lines = rows().map(({ sid, s, r, at, status, makeup }) => {
    const base = [current.name, route().name, sid, STATUS[status] + (makeup ? '（補交）' : ''), at ? hkDate(at, {}) : '', s ? s.eras.slice(0, N).filter(Boolean).length : 0, r ? where(r) : '', s ? hkDate(s.seen, {}) : ''];
    if (!r) return base;
    const q = r.q.replace(/-/g, ''), e = r.e.join('').replace(/-/g, ''), v = r.r.join(''), n = r.ch.join('').replace(/-/g, '').length;
    return [...base, r.p.length === N ? ones(r.p) : '', r.t.length === N ? ones(r.t) : '', ones(q), q.length, ones(e), n, ones(v), v.length, ...r.m, ...r.w, ...eras.map((e, i) => r.d?.[i]?.a || '')];
  });
  /* 以 = + - @ 開頭的文字前加單引號，免得試算表當成公式 */
  const cell = v => { let t = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
  const blob = new Blob(['\ufeff' + [head, ...lines].map(l => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `時空掌舵人_${current.name}_${isoDay(Date.now())}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const ACTIONS = {
  game: () => { location.href = '/'; },
  logout: async () => { await api('logout', {}); stop(); current = null; await start(); },
  password: passwordForm,
  new: () => classForm(null),
  edit: () => classForm(current),
  close: () => box.close(),
  pick: async b => { current = classes.find(c => c.code === b.dataset.code); data = null; filter = ''; render(); await refresh(); },
  filter: b => { filter = filter === b.dataset.k ? '' : b.dataset.k; render(); },
  csv: exportCsv,
  show: b => startShow(b.dataset.n === undefined ? undefined : +b.dataset.n),
  showNext: () => moveShow(1),
  showBack: () => moveShow(-1),
  showEnd: endShow,
  link: async b => {
    const url = `${location.origin}/?c=${current.code}`;
    try { await navigator.clipboard.writeText(url); b.textContent = '✔ 已複製'; setTimeout(() => { b.textContent = '複製學生連結'; }, 1800); } catch { prompt('請複製以下連結：', url); }
  },
  pin: async b => {
    if (!confirm(`重設 ${b.dataset.sid} 號的密碼？\n學生下次輸入代碼和學號時，可以自己設定新密碼。進度不受影響。`)) return;
    await api(`classes/${current.code}/students/${b.dataset.sid}/pin`, {}); await refresh();
  },
  del: async b => {
    if (!confirm(`刪除 ${b.dataset.sid} 號的雲端進度和成績？\n這個動作不能復原。`)) return;
    await api(`classes/${current.code}/students/${b.dataset.sid}`, null, 'DELETE'); await refresh();
  },
  drop: async () => {
    if (!confirm(`刪除「${current.name}」整個課堂，連同全部學生的進度和成績？\n這個動作不能復原。`)) return;
    await api('classes/' + current.code, null, 'DELETE'); box.close(); current = null; await loadClasses();
  },
};
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  try { await ACTIONS[b.dataset.act](b); } catch (x) { alert(x.code ? x.message : '連線失敗，請稍後再試。'); }
});
start();
