# 回饋

本檔記任務中發現之自有套件、全域技能、全域設定之調整與抽提提案(只增不改,處置結果另記一列),供主控核實、盤點與整合.欄位:日期、類別、對象、內容、依據.

| 日期 | 類別 | 對象 | 內容 | 依據 |
|---|---|---|---|---|
| 2026-12-06 | 自有套件(抽提候選) | 測試輔助:以 `csc.exe` 編替身外部執行檔、組模擬安裝夾與本機鏡像、記錄交給執行檔之輸入 | 本套件 `test/tools/fakeKriging.mjs` 與另一套件之 `fakeSplitter.mjs` 為同一做法(Windows 內建 C# 編譯器產替身 exe,改寫清單之 sha256 與大小,`ensureBins` 走完整真實流程,替身把收到之引數與輸入檔寫入 `runs.log`);兩套件各寫一份、細節(替身行為、記錄格式)隨套件而異,但「編譯、模擬安裝夾、鏡像、記錄與讀回」之骨架相同.建議評估抽為共用測試輔助(例如併入既有之套件測試工具套件),各套件只提供替身之 C# 原始碼與記錄格式 | `test/tools/fakeKriging.mjs:1-132`;該另一套件之同名輔助檔(讀碼比對) |
| 2026-12-06 | 全域技能 | 外審(dispatch-opencode 之遞補:Console 免費版用盡後改 Go 版) | Console 版 `deepseek-v4.1-flash-free` 於派出約 7 秒即回 `errorType: 'quota'`(`Free usage limit reached`),遞補之 Go 版 `deepseek-v4.1-flash`(`--variant high`)讀完約 17 個檔後於 2026-12-06 21:08 起 10 分鐘無任何輸出(最後事件為 `step_start`),依規定終止、不改派,未取得審查結果.提示詞與審查副本約 190 KB(含 10 個 wsemi 原始檔與規格節錄)並要求逐項核對;建議外審提示詞之檔案範圍再縮(只給改動檔與判準,不附被引用之 wsemi 原始檔),並於技能補「`high` 檔位在大量讀檔後可能長時間無輸出」之觀察 | `tmp` 內派工之 `events.log`、`stdout.log` 時間戳(本機暫存,結案已清) |
| 2026-12-10 | 自有套件 | wsemi `fsWriteTextCore` 之 JSDoc(`@returns`) | JSDoc 只寫「上層資料夾建立失敗即回傳該錯誤(上層為檔案者EEXIST)」,未列「上層資料夾之上層路徑含檔案者 `ENOTDIR`」;同版之 README〈Next release〉與破壞性變更第 124 項則兩碼並列(路徑本身為檔案 `EEXIST`、其上層為檔案 `ENOTDIR`).使用端照 JSDoc 推會預期本套件 K7 案(暫存夾設於檔案之下)為 `EEXIST`,實得 `ENOTDIR`.建議 JSDoc 與 README 同列兩碼 | wsemi 1.9.112 `src/fsWriteTextCore.mjs:23`、`README.md:368`、`sgud/rule/rulebook_breaking_124on.md` 第124項;本套件 `test/unit-input.test.mjs:471` 實得 `[ENOTDIR]` |
