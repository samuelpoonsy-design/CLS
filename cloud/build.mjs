/* 組合要上載的檔案到 dist/，並由遊戲本身抽出題目資料供老師頁面使用，免得兩邊不同步。 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
const here = f => new URL(f, import.meta.url);
const html = readFileSync(here('../dingxinji.html'), 'utf8');
const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
/* 兩難題在 missionData 之後才插入，所以整段一起執行 */
const missions = js.slice(js.indexOf('const missionData = ['), js.indexOf('/* ---------- 渲染：儀表'));
const pick = re => { const m = js.match(re); if (!m) throw new Error(`找不到 ${re}`); return m[0]; };
const list = name => pick(new RegExp(`\\nconst ${name} = [\\[{][\\s\\S]*?\\n[\\]}];`));
const fn = name => pick(new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n}`));
const data = new Function(`${missions}${['reviewData', 'prePost'].filter(n => !missions.includes(`const ${n} =`)).map(list).join('')}${['optionScore', 'bestOptions'].map(fn).join('')}
  return {
    eras: missionData.map(m => ({ juan: m.juan, era: m.era, title: m.title.split('：')[0],
      rounds: m.rounds.map(r => ({ label: r.label, dilemma: !!r.dilemma, options: r.options.map(o => ({ key: o.key, label: o.label })),
        best: r.dilemma ? null : bestOptions(r, { fa: 50, guo: 50, min: 50, wen: 50 })[0].key })),
      review: reviewData[m.id].map(q => q.q) })),
    test: prePost.map(q => q.q)
  };`)();
if (data.eras.length !== 5 || data.eras.some(e => e.rounds.length !== 5) || data.test.length !== 5) throw new Error('題目資料不完整');
mkdirSync(here('dist/'), { recursive: true });
copyFileSync(here('../dingxinji.html'), here('dist/index.html'));
for (const f of ['teacher.html', 'teacher.js', '_headers']) copyFileSync(here(f), here('dist/' + f));
writeFileSync(here('dist/quiz-data.js'), 'window.QUIZ = ' + JSON.stringify(data) + ';\n');
console.log('dist ready');
