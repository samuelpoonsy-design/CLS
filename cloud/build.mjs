/* 組合要上載的檔案到 dist/，並由遊戲本身抽出題目資料供老師頁面使用，免得兩邊不同步。 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
const here = f => new URL(f, import.meta.url);
const html = readFileSync(here('../dingxinji.html'), 'utf8');
const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
/* 題目資料全部在介面程式之前；最後一段的版本函式亦一併執行 */
const start = js.indexOf('const evidenceData = {'), end = js.indexOf('/* ---------- 渲染：儀表');
if (start < 0 || end < 0) throw new Error('找不到題目資料');
const fn = name => { const m = js.match(new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n}`)); if (!m) throw new Error('找不到 ' + name); return m[0]; };
const block = js.slice(start, end);
const helpers = ['optionScore', 'bestOptions'].filter(n => !block.includes(`function ${n}(`)).map(fn).join('');
const data = new Function('window', 'document', 'matchMedia', 'localStorage', `${block}${helpers}
  const eras = {}, levels = { j: {}, s: {} };
  for (const m of allMissions) {
    eras[m.id] = { era: m.era, title: m.title.split('：')[0], rounds: m.rounds.map((r, i) => ({ label: r.label, dilemma: !!r.dilemma, situation: r.situation, hist: historyData[m.id][i], options: r.options.map(o => ({ key: o.key, label: o.label, summary: o.summary })),
      best: r.dilemma ? null : bestOptions(r, { fa: 50, guo: 50, min: 50, wen: 50 })[0].key })) };
    for (const [k, review, test] of [['j', reviewJunior, testJunior], ['s', reviewSenior, testSenior]])
      levels[k][m.id] = { review: review[m.id].map(q => q.q), test: test[m.id].q, data: { title: dataTasks[m.id].title, q: dataTasks[m.id][k].q, pts: dataTasks[m.id][k].pts } };
  }
  return { eras, levels, editions: Object.fromEntries(Object.entries(editions).map(([id, e]) => [id, { name: e.name, sub: e.sub, ids: e.ids, level: e.level }])) };`)({ addEventListener() {} }, { addEventListener() {} }, () => ({ matches: false }), { getItem: () => null });
/* 投影模式沿用遊戲的時代配色與底紋 */
const css = (re, what) => { const m = html.match(re); if (!m) throw new Error('找不到時代配色 ' + what); return m[1]; };
for (const [id, e] of Object.entries(data.eras)) {
  e.css = css(new RegExp(`:root\\[data-era="${id}"\\]\\{(--paper[^}]*)\\}`), id);
  e.css += ' ' + css(new RegExp(`:root\\[data-era="${id}"\\] body\\{(background-image:url\\("[^"]*"\\);)\\}`), id + ' 底紋');
}
if (Object.keys(data.eras).length !== 9 || Object.values(data.eras).some(e => e.rounds.length !== 5 || e.rounds.some(r => !r.hist))) throw new Error('題目資料不完整');
/* 後端按版本卷數檢查成績，兩邊必須一致 */
const sizes = new Function('return ' + readFileSync(here('worker.js'), 'utf8').match(/const EDITIONS = (\{[^}]*\})/)[1])();
if (JSON.stringify(sizes) !== JSON.stringify(Object.fromEntries(Object.entries(data.editions).map(([id, e]) => [id, e.ids.length])))) throw new Error('worker.js 的 EDITIONS 與遊戲不一致');
const cap = +readFileSync(here('worker.js'), 'utf8').match(/r: list\(r\.r, n, v => str\(v, \/\^\[01\]\{0,(\d+)\}/)[1];
if (Object.values(data.levels).some(l => Object.values(l).some(e => e.review.length > cap))) throw new Error('回顧題數目超出 worker.js 的上限');
mkdirSync(here('dist/'), { recursive: true });
copyFileSync(here('../dingxinji.html'), here('dist/index.html'));
for (const f of ['teacher.html', 'teacher.js', '_headers']) copyFileSync(here(f), here('dist/' + f));
writeFileSync(here('dist/quiz-data.js'), 'window.QUIZ = ' + JSON.stringify(data) + ';\n');
/* 學生網址 clshist02：同一組檔案，另加 /old（2026 年 10 月的舊版，供老師讀取 TS1-／TS2- 舊代碼） */
mkdirSync(here('dist-front/'), { recursive: true });
for (const f of ['index.html', 'teacher.html', 'teacher.js', 'quiz-data.js', '_headers']) copyFileSync(here('dist/' + f), here('dist-front/' + f));
copyFileSync(here('../dingxinji_2026-10.html'), here('dist-front/old.html'));
console.log('dist ready');
