# 狀態

本檔記 w-kriging 各功能之**現況**(做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證之版本);只記現況、不寫過程(過程見 `sgud/exp/experience.md`).

本檔 2026-10-28 新建.

## 克利金內外插值 `WKriging`

- 現況: 已實作(僅 Windows):以 `kriging.exe`(PyInstaller 建置,原始碼 `srcPython/`,基於 python `pykrige`)進行二維/三維克利金內外插.`src/WKriging.mjs` 為主檔(UMD `dist/w-kriging.umd.js` 為 `module.exports = 函數`).執行期之 json 交換檔寫 `os.tmpdir()`.
- 測試(真 exe): `test/2d.test.mjs`、`test/3d.test.mjs`、`test/api-exe.test.mjs`(以本機鏡像離線供檔,不連外網).
- 輸入檢測(R-INPUT-01 規則 1~6):點之 `x`、`y`、`z`、`v` 以 `isenum` 判定並以 `Number` 轉值(不再收 `Infinity`、`'0x10'` 等);維度由全部數據點判定(任一點有有效 `v` 即 3d,缺 `v` 者 reject);無效點整批以固定詞彙字串 reject 且不起 `kriging.exe`;`opt` 經 `getOptReader` 讀,`nlags` 為不小於 1 之整數,否則取預設 9;輸入檔以 `fsWriteText`＋`chkFsResult` 寫(失敗為字串 reject),輸出檔以 `fsReadJson` 讀;測試 `test/unit-input.test.mjs`(替身 exe `test/tools/fakeKriging.mjs`,不需真 exe).
- wsemi 1.9.112 連動(kr1051,2026-12-10): 暫存夾設於檔案之下時之寫入失敗 reject 為 `[ENOTDIR] failed to write the input file`(先前 `[ENOENT]`;wsemi 建立上層資料夾失敗即回其碼),`test/unit-input.test.mjs` K7 案之斷言已同步;`src/` 未改.
- 錯誤字串與暫存檔名(晚於 1.0.103,工作樹):取不到 `kriging.exe` 之 reject 為 `ensureBins()` 錯誤物件之 `rejectText`(無者 `[E_UNKNOWN] operation failed`);交換檔路徑由 wsemi `genTmpFilePath` 產生(`w-kriging_fpIn_`/`fpOut_` 前綴).README〈Breaking changes〉已記;規則見 R-BIN-EXE-01 規則 8、9;測試 `test/unit-rejectText.test.mjs`、`test/unit-input.test.mjs`、`test/api-ensureBins.test.mjs`.
- 2d、3d 真 exe 案以相對容差 1e-6 比對估計值(`test/tools/assertNear.mjs`;`kriging.exe` 內 OpenBLAS 核心隨 CPU 型式而數值差約 1e-8).

### 點之種類、欄位鍵名、非有限之輸出與時限(kg1810,2026-12-29;晚於 1.0.110)

- 點只收一般物件與陣列,其餘(字串、數字、函數、類別實例、型別陣列)為無效點;空陣列、單一無效點、非陣列各有所屬之固定訊息;鍵名直接取自有屬性,不解析路徑;各值只讀一次,讀取拋錯視為無效點(R-INPUT-01 規則 1、3).
- 四個欄位鍵名重複者拒絕;只給 `keyZ: 'v'` 視為二維(規則 7;`test/unit-keys.test.mjs`).
- `kriging.exe` 輸出含非有限數者拒絕(規則 8);新增 `opt.timeout`,逾時即終止並清除暫存檔(解壓資料夾見下節;規則 9;`test/unit-output.test.mjs`、`test/api-exe.test.mjs`).
- 非 Windows 上需執行檔之案列為 pending,只驗輸入檢查之案照常執行(R-TEST-PLATFORM-01;`test/unit-platform.test.mjs`).
- README 已更新(〈計算不出來時之結果〉〈時限〉〈Breaking changes〉).有效輸入之結果與改前相同.全套 202 案全綠(wsemi 1.9.129).
- `variogram_model` 只收 `kriging.exe` 所支援之六種名稱,其餘取預設 `exponential` 並於 `debug` 時警告(規則 4;先前全部回 0 而不警告);四欄之點陣列加只給 `keyZ: 'v'` 者拒絕(規則 7;先前以第三欄為觀測值而不報錯).

### 外審之發現(fg1950,2026-12-31;晚於 1.0.111)

- 單一 `psTar` 與陣列內之點用同一判定(`isPlainObj`);陣列之 `length` 只讀一次且須為合法長度;鍵名重複之檢查先於讀取各點;檢查之次序定於 R-INPUT-01 規則 10.
- README 寫明 `opt.timeout` 讀取拋錯者拒絕,〈Breaking changes〉之非有限輸出分兩種寫.
- 測試:「先於取得執行檔」一律以離線且快取與鏡像皆空之環境驗(`useFake` 之 `withNoExe`);鍵名含 `.`、`[]` 之案另放依路徑可取到之不同值.
- 驗證(Windows、Node 26.15.1):`npm test` 207 案全綠、0 pending;逐條改回舊寫法 9 項皆轉紅;機械變異檢查 53 項,被殺 50,存活 3 項補案後轉為被殺;新舊對拍 6,000 組(離線)與 31 組(替身執行檔)不同 0.
- 已知之測試競態(改前即有):`unit-platform` 之子行程與主行程共用 `test/_tmp/<tag>/`,平行執行而時間重疊時主行程之夾具被刪,該案以 `[E_MANIFEST] …(code ENOENT)` 失敗;修法之建議見 `feedback.md` #7.

### 執行檔之訊息、解壓資料夾與點陣列之長度(kp2068,2027-01-01;晚於 1.0.112)

- 執行檔之輸出不印至主控台;放進拒絕訊息者經 `src/fmtState.mjs` 整理為單行、遮憑證、至多 200 個字元(規則 6;`test/unit-output.test.mjs`、`test/unit-fmtState.test.mjs`).
- `kriging.exe` 解壓於其專用之暫存資料夾(`execProcess` 之 `useTmpFolder: true`),正常結束、失敗、逾時、被終止後皆不留(逾時而約 3 秒內未能結束者,先拒絕、待其結束才刪除);自寫之 `clearExtracted` 已移除(規則 9;`test/api-exe.test.mjs`).
- 點陣列之長度以 wsemi `arrLength` 取得,回報之點數少於實際者拒絕(規則 1;`test/unit-input.test.mjs`).
- 已知缺口:執行檔內部失敗而以離開碼 0 結束者,訊息只有 `output[] is not an array`,看不出原因(`feedback.md` #8);逾時而拒絕之後執行檔才寫出輸出檔者,`w-kriging_fpOut_*.json` 留在系統暫存資料夾(規則帳本 R-INPUT-01 已知限制⑨,`feedback.md` #10).
- 驗證(Windows、Node 26.15.1、wsemi 1.9.136,2027-01-02 以 1.9.137 重跑同此數):`npm test` 217 passing、0 failing;新案對改前之 `src/` 9 案紅(含真執行檔 1 案);機械變異檢查 30 項,被殺 29,等價 1(`maskDiagText` 之空清單引數);真執行檔逾時、正常、被外部終止後系統暫存資料夾無殘留.

## 外部執行檔 kriging.exe 之取得(R-BIN-EXE-01)

- 現況: 已依制式規格 `外部執行檔之存放下載校驗與離線.md`(dspec)改造為 B 類釘選模式(bin-kriging,2026-10-28;package.json version 1.0.39 之工作樹,未發布):`bin/manifest.json`(commit `da009ee4178d632005829085bc341b7542550890`)、`src/ensureBins.mjs`(轉呼叫 wsemi 1.9.27 `fsEnsureBins`)、`toolg/genBinManifest.mjs`;`WKriging` 直接經 `ensureBins` 取得執行檔,取不到時維持字串 reject(`[code] message`);`src/autoDownloadFiles.mjs` 保留對外介面(回 `{ fpExe }`,標 `@deprecated`)改經 `ensureBins`;`WKriging.ensureBins` 供部署前預先取得;README〈外部執行檔〉已寫.已刪 `src/downloadFiles.mjs`、`scripts/install.mjs` 與 `postinstall`;`src/kriging.exe` 保留於 repo(舊版相容 S2,不入 npm 包).
- 規則: `sgud/rule/rulebook.md` R-BIN-EXE-01.
- 測試: `test/unit-binManifest.test.mjs`(T1、T2、釘選提交內位元組、S2、D1/E2、rollup)、`test/api-ensureBins.test.mjs`(T3~T7、環境變數、預設快取與 cwd 無關、`floatingManifestUrl` 不轉傳、`autoDownloadFiles`、交換檔落點、reject 型態;本機 HTTP 127.0.0.1:8943)、`test/2d.test.mjs`、`test/3d.test.mjs`.T8 不適用(非主幹模式).
- 打包檢查(2026-11-02,pk-kriging): `test/unit-binManifest.test.mjs` 之 `npm pack --dry-run` 案已依 dspec `自有套件之npm發布範圍.md` 原則 2〈套件測試之 npm 包檢查〉①改寫:不得入包只列外部執行檔與壓縮檔、`bin/` 除清單外之檔、`CLAUDE*.md`、`tmp/`、`test/_tmp/`、`.env`;`sgud/state/state.md`、`test/tools/` 須隨包;無包大小斷言(②口徑只計 `src/`、`dist/`、`bin/`,2026-11-02 時為 6 檔 298,543 B;2026-12-29 裁定不新增門檻).`.npmignore` 首段抄 `.gitignore`、其後只有第 1 條之 `src/kriging.exe`、`/bin/*`、`!/bin/manifest.json`;包清單 84 檔(改前後相同).
- 驗證(bin-kriging,2026-10-28 最終碼): 見主控任務 20261028054319 `agent-out/bin-kriging-修正報告.md`.
- 離線缺檔訊息(2026-11-18,wsemi 1.9.64 V20 連動,eb1):`E_OFFLINE_MISSING` 之訊息只列檔名與準備方法,sha256、大小、`cachePath`、`mirrorPath`、來源網址改由 `err.missing[]` 讀取;`WKriging` 之字串 reject 於離線缺檔時改為檔名＋固定說明(不改字串型態,其他錯誤碼仍 `[code] message`);`test/api-ensureBins.test.mjs` 之 T6 與字串案改驗結構欄位與固定字串,README〈外部執行檔〉已補 `err.missing[]` 範例.
- 現況(2026-12-15,wsemi 1.9.114;未發布): `src/ensureBins.mjs` 只把使用端之 `opt` 以 `callerOpt` 交給 wsemi `fsEnsureBins`,由 wsemi 一處檢測(非一般物件或不可讀即以 `E_ARG` 拒收,只取自有屬性、每鍵讀一次,不收 `pkgRoot`、`floatingManifestUrl`),本套件不自行解構.測試 `test/unit-ensureBinsOpt.test.mjs`(4 案).
- 待辦: 主控發布新版(含 `dist` 重建);舊版淘汰後移除 `src/kriging.exe`(另案).
- 已知限制: 見 R-BIN-EXE-01〈已知限制〉.
