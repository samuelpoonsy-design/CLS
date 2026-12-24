-- 只記錄課堂代碼、學號、進度與答案；不收姓名、電郵或 IP。
-- 答案包括學生在資料題自由書寫的文字（每題最多 300 字），隨學生、課堂或到期一併刪除。
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS classes (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  size INTEGER NOT NULL,        -- 最大學號
  goal INTEGER NOT NULL,        -- 做到第幾卷；卷數加 1 代表連終卷後測
  due INTEGER,                  -- 截止時間（毫秒）
  ends INTEGER NOT NULL,        -- 到期後整班資料自動刪除
  created INTEGER NOT NULL,
  edition TEXT NOT NULL DEFAULT 'old' -- 遊戲版本：j 中三、s6 中四五、a9／b9 全程；s、aj、as、old 為舊版本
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
