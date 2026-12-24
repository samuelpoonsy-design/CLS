# 課堂後端

`worker.js`（API）、`teacher.html`／`teacher.js`（老師頁面）、`schema.sql`（D1 資料庫）。遊戲本身在上一層的 `dingxinji.html`，沒有後端亦可獨立使用。

- 本機測試：建立 `.dev.vars`（`APP_KEY=任何文字`），執行 `node build.mjs`、`npx wrangler d1 execute clshist-class --local --file schema.sql`、`npx wrangler dev`。
- 上線：`node build.mjs` 後把 `dist/` 及 `worker.js` 部署到 `clshist03`。`APP_KEY` 是 Worker secret，更換後全部學生密碼及登入都會失效。
- 學生網址 `clshist02`：`dist-front/` 加 `front/worker.js`，`/api/*` 經 service binding 轉交 `clshist03`，兩條網址共用同一資料庫與老師帳戶；`/old` 是 2026 年 10 月的舊版。先更新 `clshist03` 試用，滿意才更新 `clshist02`；`clshist03` 不可刪除。
- 老師不設密碼，用專用連結 `/teacher#k=<64 位十六進位隨機碼>` 打開。遺失連結：把 `settings` 表的 `pw` 改為新隨機碼的 SHA-256。不要把連結放進程式庫。
- 課堂版本（`classes.edition`）決定卷數與題目；`worker.js` 的 `EDITIONS` 要與遊戲的 `editions` 一致，`build.mjs` 會核對。
- 只儲存課堂代碼、學號、進度、答案（包括資料題所寫的文字，每題最多 300 字）和登入雜湊；到期課堂由每日排程刪除。
- 投影模式的題目、史實、時代配色與底紋由 `build.mjs` 從遊戲抽出，改遊戲後要重新執行一次。
