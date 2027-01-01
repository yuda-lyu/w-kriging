# 累積經驗

本檔為執行工作時特有之累積經驗,留給後續之嘗試、執行與判斷,由agent自行編列、擴充與維護.過長時抽出舊者為`experience_<年月日>.md`,並於本檔註明何時抽出.

## 改用 wsemi 之 `useTmpFolder`、`arrLength`,執行檔文字之整理(kp2068,2027-01-01)

- **專用暫存資料夾比事後辨識可靠**:原以 pid 加建立時刻找出逾時殘留之 `_MEI*`,只在逾時之路徑執行;`kriging.exe` 執行中被其他程式終止者(離開碼 1)不走該路徑,實測仍留下一份.改由 `execProcess` 給專用資料夾後,正常、逾時、被外部終止三者皆無殘留.
- **驗「取暫存位置受該選項影響」須看執行當中**:只驗結束後無殘留,改前改後皆綠;執行中輪詢暫存資料夾,改前 `_MEI*` 直接在系統暫存資料夾下,改後只在 `wsemi-exec-*` 內,才分得出.
- **只改 `TMP` 造不出執行檔失敗**:`TEMP` 仍有效時執行檔照常成功.要取真失敗輸出,可用截斷之執行檔(離開碼 4294967295,`Cannot open PyInstaller archive …`)、非執行檔(`spawn[UNKNOWN]`)、不存在之路徑(`spawn[ENOENT]`)、執行中終止(`code[1]:`).
- **輸出經 `fmtState` 後,前綴與首段仍在**:上列四種之失敗原因在改後皆可辨認;被截去者為第二個路徑之後半.
- **逾時後不得於回覆當下斷言「無殘留」**:`execProcess` 於終止後約 3 秒仍未收到結束者先回覆,待執行檔結束才刪除專用資料夾.整機忙碌時終止本身即逾 3 秒:全套單次全綠,而 `api-exe`、`unit-output` 連跑 5 次有 2 次紅(共 3 案),紅的都是多一個 `wsemi-exec-*`.改以 `test/tools/waitUntil.mjs` 等到條件成立才斷言.此機制不需整機負載即可重現:以脫離程序樹而仍握著輸出管線之孫行程代替執行檔,回覆於終止後 3 秒發生,資料夾於其結束後刪除.
- **「短暫占用」不以真行程占住**:占住者放開之時刻隨負載而變,逾重試之總時限(約 2 秒)即刪不掉而偶發紅;改為攔 `fs.rmSync` 使前 3 次得 `EBUSY`,並斷言共刪 4 次.
- **`output[] is not an array` 不含原因**:執行檔內部失敗而離開碼為 0 者(輸入檔不存在、不是 base64、不是 json),其錯誤內容在標準輸出而未被採用;改前即如此,列為回饋 #8.

## 外審之發現(fg1950,2026-12-31)

- **「替身沒有被執行」不等於「沒有去取得執行檔」**:以替身之執行紀錄為 0 筆驗「先於取得執行檔」者,把檢測移到取得之後、執行之前仍全綠.須使取得必然失敗(離線而快取與鏡像皆空),並以有效輸入作對照,確認該環境真的走到取得.
- **lodash `get` 對恰有該鍵之物件取字面鍵**:同一物件另放依路徑可取到之值,只擋得住「先解析路徑」之寫法;改回 lodash `get` 者仍綠,須由「只有巢狀資料」之案擋.兩案缺一不可.
- **同一種點走兩個入口時,兩處之判定要同一個函數**:陣列內之點以 `isPlainObj`、單一點之入口以 `isobj`,帶標籤之一般物件即一收一拒.改判定函數時,把「同一輸入換另一種給法」列為輸入空間之一軸.

## 點之種類、鍵名、非有限輸出、時限(kg1810,2026-12-29)

- **PyInstaller 單檔被強制終止會留下解壓資料夾**:`kriging.exe` 執行時解壓至 `<暫存資料夾>/_MEI<pid><1 碼>`,正常結束自行刪除,被 `taskkill` 者留下(實測 51、117、152 MB).只驗[行程已結束、交換檔已刪]看不到,須列出整個暫存資料夾之內容.刪除時以本次之 pid 加建立時刻辨識,不可刪全部 `_MEI*`:其他程式也用同一前綴.
- **`isearr` 不是[是否為陣列]**:其對 `[]`、`[{}]`、`[null]`、`['']` 皆回 false.用它判定陣列時,空陣列與單一無效元素會得到[不是陣列]之訊息,而兩個無效元素者卻得到指出索引之訊息;測試須含[只有一個元素且無效]一格.
- **外審所述成因要逐條實跑**:[鍵名被當路徑解析而讀不到扁平資料]不成立(lodash `get` 對恰有該鍵之物件視為字面),成立的是[巢狀資料被接受,而回傳之鍵名為整串路徑].照原述寫測試會對改前版也是綠.
- **`python json.dumps` 寫出之 `NaN` 不是合法 JSON**:讀檔解析失敗時原訊息只是 `output[] is not an array`,看不出是資料無法計算;須以原文辨識.回傳全 0 者則無從由輸出分辨.
- **真 exe 之探測要控制案數**:每次執行約 2 秒,電腦忙碌時 5 至 8 秒;六種模式乘二十種輸入之全表過久,改為先跑兩種模式之全表,再以其餘模式只跑出現差異之輸入.寫入文件時須註明哪些是實測之模式.
- **共用輔助存下 `it` 會使平行執行時漏跑而仍全綠**:輔助模組寫 `let itExe = isWin ? it : it.skip`,單檔執行全數正常,`mocha --parallel` 下同一工作者之第二檔起,經它登記之案全部不見(本輪四檔少 9 案,摘要仍為全數通過).發現之線索為[對改前原始碼應紅之案不在紅案清單];只看 passing 與離開碼看不出.改為函數、於呼叫當下取用 `it`,並以平行與逐檔之案數相同守門.
- **非 Windows 之測試註冊數**:檔首以平台 `return` 者於 CI 為 0 案而仍算通過;在 Windows 上以預載模組改寫 `process.platform` 另起 mocha,即可驗註冊數與略過數.

## 改用 wsemi 之 `rejectText` 與 `genTmpFilePath`(kr1368,2026-12-19)

- **`rejectText` 會把多行訊息併成一行**:自組之 `[code] message` 換成錯誤物件之 `rejectText` 時,下載類錯誤(訊息帶 `hint:`、`note:` 行)之換行改為空白;只以離線缺檔案比對會看不到此差異.對照法:以同一批情境(離線缺檔、鏡像檔不符、404、雜湊或大小不符、網路錯誤、清單壞、鏡像網址帶帳密、快取在檔案之下、目標為資料夾、替身拋出非 wsemi 之值)各跑改前版與改後版之 `WKriging`,逐字比對.
- **殘檔篩選式改版時要有鑑別力證明**:舊式 `^_.*_fp(In|Out)\.json$` 對新檔名一律不匹配,清除斷言照樣全綠(拿掉 `unlinkSync` 後舊測試 40 案全過、新測試 4 案紅);現行測試以實際交給 exe 之檔名驗篩選式能匹配,檔名格式再改即轉紅.

## 輸入檢測(R-INPUT-01,2026-12-06)

- **替身之行為不以產品之選項切換**(2026-12-29):替身 exe 原依 `opt.variogram_model` 之值切換(`'fake-hang'` 等);該選項改為只收六種名稱後,十案同時失去替身之行為.改由環境變數 `FAKE_KRIGING_MODE` 切換(`useFake.mjs` 之 `kgAs`),與產品選項無關;因環境變數為行程共用,`kgAs` 不可與他次呼叫並行.
- **替身 exe 取代真 exe 驗「交給 exe 之輸入」**:真 `kriging.exe` 為 57 MB 之 PyInstaller 單檔,起動慢且看不到它收到什麼;`test/tools/fakeKriging.mjs` 以 Windows 內建 `csc.exe` 編一支替身(記錄收到之 base64 引數與 `fpIn` 原文、以確定性函數產 `fpOut`、遇 `null` 同真 exe 之 `float(None)` 失敗),配合模擬安裝夾(`src/*.mjs` 加改寫 sha256 之 `bin/manifest.json`)與本機鏡像,使 `WKriging` 走完整真實流程(`ensureBins` 校驗、起行程、寫讀 json);一次編譯約 1~2 秒,整檔 40 案約 11 秒.環境變數 `W_KRIGING_TEST_SRC` 指向舊版 `src` 副本即得修前紅(28 紅 12 綠:綠者為有效輸入之不變行為與 K9 之字串 reject).
- **`isnum` 加 `cdbl` 與 `isenum` 加 `Number` 之差異(修前實測交給 exe 之值)**:`Infinity`→`1.7976931348623157e+308`、`'Infinity'` 同、`'0x10'`→16、`'0b11'`→3、`'1e-400'`→0、`nlags: 2.7`→3、`nlags: Infinity`→`1.7976931348623157e+308`、`nlags: '0x10'`→16;3 維資料首點之 `v` 為 `'-'` 或缺欄時整批以 2 維送出(`src` 每列只有 3 個值,`z` 座標被當觀測值).有效輸入(有限數與十進位數字字串)兩者逐位相同.
- **無效點之處置(整批 reject 而非略過)之依據**:`kriging.exe` 對 `null` 本就整批失敗(`output[] is not an array`);回傳以索引與內插點對位,略過內插點即失去對位;略過數據點靜默改變全部內插值.同層之 w-gis `interp2Kriging`(純 JS 之克利金)數據點經 `ptsXYZtoArr` 篩選、全無有效時回 `{ err }`(讀碼,未逐項實測其略過之細節),屬另一契約(其輸入來自使用者網格流程,輸出為格值),本套件維持 reject.
- **維度判定**:先前只看首點,故改為「任一數據點有有效 `v` 即 3d、3d 時缺 `v` 者 reject」,reject 之索引即缺 `v` 之點(而非與首點不一致之點),使用端一眼可見是哪一點缺欄.
- **L3 對拍語料之陷阱**(自寫語料時踩到,皆為語料錯而非產品差異):①自訂鍵名之點須經 `opt.keyX…` 指定,語料若同時產生「不給 opt」之案,兩版皆報無效而差異;②單一內插點只有物件形式,陣列形式之單點 `[x,y]` 會被當成兩個無效點(兩版結果不同,屬無效輸入之行為改變);③`toExponential` 對 `1.7976931348623157e308` 捨入後溢位為 `Infinity`,字串化極大值時改用 `String`.以植入變異驗語料有鑑別力:把轉值改為 `Math.round(Number(a))` 得 194/300 案不同、把 `nlags` 預設改 10 得 212/300 案不同;比對工具另以「多一案、少一案、改一位數字、改 opt、改回傳值」五種變異驗過.
- **機械變異檢查之收穫**(首輪 95/109 殺、14 存活 → 補案後 104/106 殺、2 存活皆等價):①「未需要之欄位不讀取」(2d 內插點之 `z`、3d 內插點之 `v`)原無案,補「該欄位為讀取即拋錯之存取器仍被接受」一案即殺 4 項;②警告訊息內之預設值描述(四個鍵名各一)原無案,補四鍵同時給無效值加 `debug` 之一案;③寫入失敗之 `[code]` 前綴以正規式 `(\[CODE\] )?msg` 斷言時,「去掉前綴」之變異存活,改斷言完整字串(Windows 下 `ENOENT`;自 wsemi 1.9.112 起 `fsWriteText` 於上層資料夾建立失敗即回建立資料夾之錯誤碼,該案之暫存夾設於檔案之下,上層路徑含檔案而改為 `ENOTDIR`,Windows 與 posix 一致,仍斷言完整字串 `[ENOTDIR] failed to write the input file`);④自己多加之「寫入失敗後盡力移除輸入檔」無法以測試重現(寫入失敗時檔並不存在),屬不能驗證之防禦碼且修改前並無此行為,移除而不是硬補案.等價變異 `gv(…, 5)` 與 `: 1` 以「對修改前版 L3 對拍 300 案差異 0」加比較式分析為證.
- **外審停滯**:Console 免費版 `deepseek-v4.1-flash-free` 於派出 7 秒即額度用盡,遞補之 Go 版讀完 17 個檔後 10 分鐘無輸出,依規定終止、不改派,未取得審查結果;審查副本含 10 個 wsemi 原始檔與規格節錄(約 190 KB),屬提示詞過重之疑點(見回饋).
- **工作樹換行**:本庫 `core.autocrlf=true`,工作樹之檔(含 `Write` 新建者)皆為 CRLF,HEAD 為 LF;改檔後以 `grep -c $'\r$'` 對照總行數確認無混雜.

## wsemi 1.9.112 連動之寫入失敗碼(kr1051,2026-12-10)

- **依賴改錯誤碼時,完整字串斷言轉紅是預期之鑑別力**:全庫連動升 wsemi 1.9.112 後,寫入失敗案由 `[ENOENT]` 變 `[ENOTDIR]`(wsemi 破壞性變更第 124 項:建立上層資料夾失敗不再被吞);產品之 reject 形式 `[code] 固定詞彙` 不變,只改斷言之碼與敘述,不改回正規式(正規式會使「去掉前綴」之變異存活,見上節③).先讀 wsemi 之 JSDoc 與 README〈Next release〉確認為既定行為再改,不憑實得值改斷言.

## 離線缺檔訊息改結構欄位(eb1,2026-11-18)

- wsemi 1.9.64 起 `E_OFFLINE_MISSING` 訊息不帶值(V20):T6 兩案由訊息驗 sha256、大小、路徑改驗 `err.missing[0]`(`mirrorPath` 於未設鏡像為 `null`,故鏡像位置另以設了鏡像之案驗);`WKriging` 之字串 reject 不再轉述 wsemi 之訊息(其指向「this error 之 missing 欄位」,字串沒有),離線缺檔時改為 `[E_OFFLINE_MISSING] kriging.exe: <固定說明>`,測試以全文相等守住並實跑字串所指引之 `ensureBins()` 驗放置位置.

## 打包檢查測試改寫(pk-kriging,2026-11-02)

- **紅燈成因**:全庫連動(第 262 項批次)調整 `.npmignore` 後 `sgud/` 已隨包,舊斷言「`sgud/` 不得入包」變紅(改前 32 過 1 敗);規格改為 `sgud/`、`docs/`、`test/`、`toolg/` 等 git 版控內容隨包,只有外部執行檔與壓縮檔、`bin/` 除清單外之檔、`CLAUDE*.md`、`tmp/`、`test/_tmp/`、`.env` 不得入包(dspec `自有套件之npm發布範圍.md` 原則 2〈套件測試之 npm 包檢查〉①).
- **作法**:`npm pack --dry-run --json` 與誘餌檔移到巢狀 `describe` 的 `before` 一次產生清單,兩個 `it` 共用(排除案、隨包案);巢狀 `before` 仍受外層 `after` 清理(`test/_tmp/binManifest`、`bin-cache/_probe_T1`).
- **變異證明法**:放假 `src/…exe` 與 `docs/…dll` → 排除案紅;`.npmignore` 暫加 `sgud` → 隨包案紅;`.npmignore` 暫刪 `test/_tmp` → 誘餌 `test/_tmp/binManifest/leak/kriging.exe` 入包而紅;還原後綠.變異期間只跑單檔(`mocha --no-parallel`),不與全套並行.
- **`.npmignore` 寫法**:npm 有 `.npmignore` 即不讀 `.gitignore`,首段須完整抄 `.gitignore`;`/test/_tmp/` 已含於首段之 `test/_tmp`,不重複列.

## 外部執行檔改造(bin-kriging,2026-10-28)

- **`test for 2d2` 改造前即紅,原因為數值而非程式**:純 HEAD 副本(`git archive HEAD`,舊碼＋舊測試,`src/kriging.exe`＝`bin/kriging.exe`)連跑 5 次皆同一結果:期望 `94.89492366904084`、實得 `94.89492259049084`(相對差約 1.1e-8);`2d1`(`1.8997805977145759`)與 `3d1`(`1.666666666666666`)位元相同而綠.以環境變數 `OPENBLAS_CORETYPE` 探測(`kriging.exe` 為 PyInstaller 內含 scipy/OpenBLAS 之 DYNAMIC_ARCH 版):未設/Haswell/Zen 皆得 `…259049084`,Sandybridge 得 `94.89491170087491`、Nehalem 得 `…081`、Prescott 得 `94.89491240528662`——證明 OpenBLAS 核心型式會使 2d2 之數值在 1e-8 量級變動,期望值很可能取自另一型 CPU(如 AVX-512 機;本機 i7-12700 設 SkylakeX 會使 exe 失敗,無法比對).`kriging.exe` 自 2023-11-18 未重建,測試期望值為 2025-07-05 所設.**不得放寬斷言了事**,列待裁示.
- **舊路徑偵測以 cwd 為準之陷阱**:原 `autoDownloadFiles` 以 `path.resolve()`(cwd)找 `<cwd>/src/kriging.exe` 與 `<cwd>/node_modules/w-kriging/src/kriging.exe`,與套件實際所在無關;新制以 `import.meta.url` 推套件根(`src/`、`dist/` 同為套件根下一層),測試以子行程於他處 cwd 呼叫確認.
- **修前紅之作法**:新測試需 `bin/manifest.json` 才能載入;故先產清單,再 `git archive HEAD` 解到 `./tmp/bin-kriging/old/`(Node 沿父層找 `node_modules`,免連接點),放入新測試與清單,以 repo 根之 mocha(`tmp/bin-kriging/runIn.mjs` 指定 cwd)跑,得 T1 與 D1/E2 與 rollup 案紅、`api-ensureBins` 因缺 `src/ensureBins.mjs` 載入失敗.
- **UMD 驗證**:於 `./tmp/bin-kriging/umd` 以 `toolg/gDistRollup.mjs` 相同之 external/globals 重建(不動 repo 之 `dist/`),組假套件(`dist/` + `bin/manifest.json`)載入:為函數、`Object.keys` 只有 `ensureBins`、離線缺檔訊息之應放路徑為假套件根之 `bin-cache`、主函數以字串 reject.
- **npm 12 `npm i` 副作用**:`npm i wsemi@1.9.27` 會把 `package-lock.json` 之 `resolved` 欄全部移除、補 `package.json` 檔尾換行、鎖檔 root version 同步;移除 `postinstall` 後 root 之 `hasInstallScript` 須一併由鎖檔移除(本輪由 `npm i` 自動處理).
- **等測試鎖**:`quiet-run --lock` 於他套件持鎖時會等數分鐘至十數分鐘;等待中做不影響該次測試之文件撰寫與 `./tmp` 內之 UMD 驗證,不改 `src/`、`test/`.
