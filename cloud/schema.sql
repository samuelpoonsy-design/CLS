-- 只記錄課堂代碼、學號、進度與答案；不收姓名、電郵或 IP。
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS classes (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  size INTEGER NOT NULL,        -- 最大學號
  goal INTEGER NOT NULL,        -- 1–5 做到第幾卷，6 連終卷後測
  due INTEGER,                  -- 截止時間（毫秒）
  ends INTEGER NOT NULL,        -- 到期後整班資料自動刪除
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS students (
  code TEXT NOT NULL,
  sid INTEGER NOT NULL,
  pin TEXT NOT NULL,            -- 加鹽雜湊；空字串＝老師已重設，下次登入時再設定
  nonce TEXT NOT NULL,          -- 更換後舊裝置的登入即失效
  fails INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL DEFAULT 0,
  dev TEXT NOT NULL DEFAULT '',
  save TEXT NOT NULL DEFAULT '',
  run TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT '',
  eras TEXT NOT NULL DEFAULT '[0,0,0,0,0,0]', -- 首次完成各卷及終卷的時間
  created INTEGER NOT NULL,
  seen INTEGER NOT NULL,
  PRIMARY KEY (code, sid)
);
