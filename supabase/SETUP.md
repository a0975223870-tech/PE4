# PE Lab 獨立帳號儲存

使用全新的 Supabase 專案，不連接工作區其他 App 的專案。前端維持 GitHub Pages，不需 GPT 帳號。

1. 在新專案執行 `001_pe_lab.sql`。資料表啟用 RLS，每位使用者只能存取自己的紀錄。
2. Authentication 啟用 Email／Password，建議保留 Email 確認。Site URL 設為 `https://a0975223870-tech.github.io/PE4/`，Redirect URLs 加入同一網址。
3. 將專案 URL 及 **publishable key** 填入工作區的 `public/cloud-config.js`（GitHub Pages 儲存庫根目錄為 `cloud-config.js`）。不得放入 secret 或 service_role 金鑰。
4. 正式開放註冊前，設定寄信服務並檢查驗證信、重設密碼的實際送達與跳轉。
5. 使用兩個測試帳號驗證：註冊、確認 Email、登入、登出、重設密碼、跨裝置存取，以及 A 帳號不能讀寫 B 的紀錄。

連線未設定時，網站會明確顯示「帳號儲存尚未啟用」，裝置個股庫照常使用。雲端記錄不會寫入既有 IndexedDB，裝置紀錄也不會自動上傳；登入後可切換資料來源，或明確按「複製目前個股到帳號」。不同裝置更新同一份記錄時，版本檢查會阻擋過期覆蓋。

SDK 為官方 `@supabase/supabase-js` 2.119.2 的瀏覽器版，保存在 `public/supabase-sdk.js`，原授權見 `public/supabase-LICENSE.txt`。
