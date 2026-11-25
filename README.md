# 本益比計算器｜PE Lab

直接使用：https://a0975223870-tech.github.io/PE4/

這是純 HTML、CSS、JavaScript 的 GitHub Pages 網站，訪客不需要 GPT、ChatGPT 或 GitHub 登入。資料由瀏覽器直接向 FinMind 查詢。

## 功能

- 台股五個完整年度的 EPS、最高／最低價與本益比統計，排除零價格、無成交與衝突紀錄。
- 三組可修改年度的 EPS 預估，依目前輸入股價計算各年目前 PE。
- 自訂預期 PE、上下間距與檔數，並可逐列修改 PE；並列各年情境價格與價差報酬。
- 個股檔案自動儲存、JSON 下載與匯入；保留舊版檔案相容性。
- Excel 匯出、研究摘要與 A4 PDF 總結報表。PDF 按「匯出 PDF」後選擇「另存為 PDF」。

## 部署與更新

本儲存庫的 main 分支根目錄就是可發布網站，index.html 與所有 .js／.css／.svg 檔放在同一層。GitHub Pages 使用 Settings → Pages → Deploy from a branch → main → / (root)。不需要安裝套件、伺服器或 GPT API Key。更新檔案提交後，GitHub 的 pages build and deployment 會發布新版本。

.nojekyll 保持原始靜態檔案的發布方式。網頁資產與模組使用相對路徑，支援 /PE4/ 子目錄。

## 資料與保存

查詢來源為 https://api.finmindtrade.com/api/v4/data 。FinMind 若因額度或登入政策要求 Token，可在「連線設定」填寫自己的 FinMind Token；這與 GPT 登入無關。Token 僅保留於目前分頁記憶體，不寫入儲存庫、個股檔案、Excel 或瀏覽器資料庫。

各人查詢、預估與備註保存在自己的瀏覽器 IndexedDB，不會上傳 GitHub 或分享給其他訪客。跨裝置或從原 chatgpt.site 網址移轉時，先在原網址下載個股 JSON，再在新網址的「個股檔案」匯入。清除瀏覽器資料會刪除本機紀錄。

EPS 為 FinMind 原始各期合計，非重編年報值；未來 EPS 與情境 PE 為使用者假設。零／負 EPS 或未完成資料檢核時不產生對應 PE。情境報酬不含股利、手續費與稅，非年化報酬。

資料說明：[行情](https://finmind.github.io/tutor/TaiwanMarket/Technical/) · [EPS 與公司行動](https://finmind.github.io/tutor/TaiwanMarket/Fundamental/)
