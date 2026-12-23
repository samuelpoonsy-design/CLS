# 課堂後端

`worker.js`（API）、`teacher.html`／`teacher.js`（老師頁面）、`schema.sql`（D1 資料庫）。遊戲本身在上一層的 `dingxinji.html`，沒有後端亦可獨立使用。

- 本機測試：建立 `.dev.vars`（`APP_KEY=任何文字`），執行 `node build.mjs`、`npx wrangler d1 execute clshist-class --local --file schema.sql`、`npx wrangler dev`。
- 上線：`node build.mjs` 後把 `dist/` 及 `worker.js` 部署到 `clshist03`。`APP_KEY` 是 Worker secret，更換後全部學生密碼及登入都會失效。
- 忘記老師密碼：在 `settings` 表寫入 `setup`＝新設定碼的 SHA-256，再打開 `/teacher#setup`。設定碼只可用一次。
- 只儲存課堂代碼、學號、進度、答案和登入雜湊；到期課堂由每日排程刪除。
- 投影模式的題目、史實、時代配色與底紋由 `build.mjs` 從遊戲抽出，改遊戲後要重新執行一次。
