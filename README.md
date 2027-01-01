# w-kriging
A tool for kriging.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-kriging.svg?style=flat)](https://npmjs.org/package/w-kriging) 
[![license](https://img.shields.io/npm/l/w-kriging.svg?style=flat)](https://npmjs.org/package/w-kriging) 
[![npm download](https://img.shields.io/npm/dt/w-kriging.svg)](https://npmjs.org/package/w-kriging) 
[![npm download](https://img.shields.io/npm/dm/w-kriging.svg)](https://npmjs.org/package/w-kriging) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-kriging.svg)](https://www.jsdelivr.com/package/npm/w-kriging)

## 定位
以克利金法進行二維與三維空間內插之工具

## 何時用 / 不適用
- 適用:由二維或三維觀測點內插指定位置之值
- 適用:要指定變異圖模式(`variogram_model`:linear、power、gaussian、spherical、exponential、hole-effect)與分組數(`nlags`)
- 不適用:非 Windows 環境(以外部執行檔 `kriging.exe` 計算)
- 不適用:普通克利金以外之方法,或需要估計變異數者(只回傳內插值)
- 不適用:瀏覽器端或不使用外部執行檔之二維內插請用 `w-gis`(`interp2`)

## API 一覽
<!-- wpt:api:start files=WKriging.mjs -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WKriging | psSrc, psTar, [opt], [opt.debug], [opt.funLog], [opt.keyX], [opt.keyY], [opt.keyZ], [opt.keyV], [opt.variogram_model], [opt.nlags], [opt.timeout] | Kriging內外插值，支援2D與3D |

<!-- wpt:api:end -->

## Core
> `w-kriging` is based on the `pykrige` in `python`, and only run in `Windows`.

## 外部執行檔

本套件執行時需要下列外部執行檔，不含於 npm 包：

| 檔名 | 用途 | 來源 |
|---|---|---|
| kriging.exe | 以 `pykrige` 進行克利金空間內插(僅 Windows；由 `srcPython/` 以 Python 打包而成) | 本套件 GitHub repo 之 `bin/`(釘選提交，網址見 `bin/manifest.json`) |

- 首次使用到 `WKriging` 時自動下載(或預先呼叫 `ensureBins()`)，以 `bin/manifest.json` 所載之 SHA-256 與大小校驗後存於 `<套件根>/bin-cache/<sha256>/`；之後自快取取得(亦校驗，不符即重新取得)。安裝時不下載。執行時之暫存 json 寫於作業系統暫存資料夾，不寫快取資料夾。
- 取不到執行檔時，`WKriging` 仍以字串 reject，內容為 `ensureBins()` 所拒絕之錯誤物件之 `rejectText`，即一行之 `[code] message`(如 `[E_HASH_MISMATCH] ...`)；離線缺檔(`E_OFFLINE_MISSING`)之字串只含檔名與固定說明(離線準備請呼叫 `ensureBins()` 並讀 `err.missing[]` 取得放置位置)，不帶路徑與 sha256。`ensureBins()` 則 reject 帶 `code` 與 `missing` 之 `Error`。
- 環境變數：
  - `W_BIN_CACHE=<資料夾>`：快取改放 `<資料夾>/w-kriging/`(套件所在之 `node_modules` 唯讀時使用，多套件可共用同一資料夾)。
  - `W_BIN_MIRROR=<資料夾或 http(s) 網址>`：內網鏡像，先找鏡像再連 GitHub；結構為 `<鏡像>/w-kriging/<sha256>/kriging.exe`。鏡像之檔同樣以清單校驗，不符即不用。
  - `W_BIN_OFFLINE=1`：不連 GitHub，只用快取與鏡像（鏡像為網址時仍會連到該鏡像）；缺檔時 reject 帶 `code === 'E_OFFLINE_MISSING'` 之錯誤，其訊息只列缺哪個檔(檔名)與準備方法，不帶路徑與 sha256；缺檔之 sha256、大小、應放之位置(`cachePath` 為快取內之完整路徑，有設鏡像時另有 `mirrorPath`)與來源網址在錯誤物件之 `err.missing[]`(見下)。
- 離線部署：
  1. 在可連網之電腦設 `W_BIN_CACHE=<空資料夾>`，執行一次 `ensureBins()`(或使用到 `WKriging` 一次)。
  2. 把該資料夾整個帶到內網電腦，設 `W_BIN_MIRROR=<該資料夾>`(全離線時另設 `W_BIN_OFFLINE=1`)。
- 舊版(1.0.39 以前)於執行時自 GitHub 主幹 `src/kriging.exe` 下載；該舊路徑檔仍保留於 repo(不入 npm 包)，供舊版使用。`w-kriging/src/autoDownloadFiles.mjs` 已標為 `@deprecated`，保留供既有之深層匯入者，內部改經 `ensureBins`。

```alias
import ensureBins from 'w-kriging/src/ensureBins.mjs'
//import WKriging from 'w-kriging' => WKriging.ensureBins 亦同

//部署前預先取得, resolve回傳{ 'kriging.exe': 絕對路徑 }
let bins = await ensureBins()
console.log(bins)
```

離線缺檔時之放置位置自 `err.missing[]` 讀取：

```alias
import ensureBins from 'w-kriging/src/ensureBins.mjs'

try {
    await ensureBins()
}
catch (err) {
    if (err.code === 'E_OFFLINE_MISSING') {
        //err.missing[0]: { name, sha256, size, cachePath, mirrorPath, url, ... }，把 kriging.exe 放在 cachePath(或 mirrorPath)
        console.log(err.missing)
    }
}
```

## Installation

### Using npm(ES6 module):
```alias
npm i w-kriging
```

#### Example 2D:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-kriging/blob/master/g-2d.mjs)]
```alias
import WKriging from './src/WKriging.mjs'
//import WKriging from 'w-kriging/src/WKriging.mjs'
//import WKriging from 'w-kriging'


async function test2d1() {

    let psSrc = [
        {
            x: -0.1, y: -0.1, z: 0
        },
        {
            x: 1, y: 0, z: 0
        },
        {
            x: 1, y: 1, z: 10
        },
        {
            x: 0, y: 1, z: 0
        },
    ]
    let psTar = [
        { x: 0.1, y: 0.95 },
    ]
    let opt = {
        variogram_model: 'gaussian',
        nlags: 9,
    }

    let r = await WKriging(psSrc, psTar, opt)
    console.log('test2d1', r)
    // => test2d [ { x: 0.1, y: 0.95, z: 1.8997805977145759 } ]

}
test2d1()
    .catch((err) => {
        console.log('catch', err)
    })


async function test2d2() {

    let psSrc = [{ x: 243, y: 206, z: 95 }, { x: 233, y: 225, z: 146 }, { x: 21, y: 325, z: 22 }, { x: 953, y: 28, z: 223 }, { x: 1092, y: 290, z: 39 }, { x: 744, y: 200, z: 191 }, { x: 174, y: 3, z: 22 }, { x: 537, y: 368, z: 249 }, { x: 1151, y: 371, z: 86 }, { x: 814, y: 252, z: 125 }]

    let psTar = [{
        x: 243,
        y: 205,
    }]

    let opt = {
        variogram_model: 'exponential',
        nlags: 9,
    }

    let r = await WKriging(psSrc, psTar, opt)
    console.log('test2d2', r)
    // => test2d [ { x: 243, y: 205, z: 94.89492366904084 } ]

}
test2d2()
    .catch((err) => {
        console.log('catch', err)
    })
```

#### Example 3D:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-kriging/blob/master/g-3d.mjs)]
```alias
import WKriging from './src/WKriging.mjs'
//import WKriging from 'w-kriging/src/WKriging.mjs'
//import WKriging from 'w-kriging'


async function test3d1() {

    let psSrc = [
        {
            x: -0.1, y: -0.1, z: -0.1, v: 0
        },
        {
            x: 1, y: 0, z: 0, v: 0
        },
        {
            x: 1, y: 1, z: 0, v: 0
        },
        {
            x: 0, y: 0, z: 1, v: 0
        },
        {
            x: 1, y: 0, z: 1, v: 0
        },
        {
            x: 1, y: 1, z: 1, v: 10
        },
    ]
    let psTar = [
        {
            x: 0.1, y: 0.1, z: 0.95
        },
    ]
    let opt = {
        variogram_model: 'gaussian',
        nlags: 9,
    }

    let r = await WKriging(psSrc, psTar, opt)
    console.log('test3d1', r)
    // => test3d [ { x: 0.1, y: 0.1, z: 0.95, v: 1.666666666666666 } ]

}
test3d1()
    .catch((err) => {
        console.log('catch', err)
    })
```

## 用法
取自 `g-2d.mjs`。資料無法計算時可能回傳 `0` 或 reject,見〈計算不出來時之結果〉。
```alias
import WKriging from 'w-kriging'

//僅限Windows; 首次使用會下載kriging.exe(離線環境之準備見〈外部執行檔〉)
let psSrc = [
    { x: -0.1, y: -0.1, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 1, y: 1, z: 10 },
    { x: 0, y: 1, z: 0 },
]
let r = await WKriging(psSrc, [{ x: 0.1, y: 0.95 }], { variogram_model: 'gaussian', nlags: 9 })
console.log(r)
// => [ { x: 0.1, y: 0.95, z: 1.8997805977145759 } ]
```

### 計算不出來時之結果

| 輸入情形 | 結果 |
|---|---|
| 各觀測值全部相同(含全為 0) | **resolve**,各內插點之估計值皆為 `0` |
| 只有一個數據點,或全部數據點在同一位置 | **resolve**,皆為 `0` |
| 座標或觀測值之量級極端(實測:座標約 `1e200` 或 `1e-200`、觀測值約 `1e150`) | **resolve**,皆為 `0` |
| 只有兩個數據點 | 依 `variogram_model` 而異:實測 `exponential` 可算出,`linear` 皆為 `0` |
| `linear`、`power`、`hole-effect` 而內插點離數據點極遠(實測座標 `1e200`) | **reject** `can not compute with the given points: kriging.exe returned a value that is not a finite number`;整批 reject,不回傳其餘內插點 |
| 任一點無效、空陣列 | **reject**,固定訊息指出是哪一點,不起 `kriging.exe` |
| 逾 `opt.timeout` | **reject** `[E_TIMEOUT] kriging.exe did not finish within opt.timeout` |

- 估計值全為 `0` 時,無法由回傳值分辨是[算不出來]或[估計值確為 0];呼叫前請先確認觀測值不全相同、數據點不只一處。
- 表中之 `0` 以 `exponential` 與 `linear` 實測,其他模式未逐一實測。
- 三個以上之數據點而共線,或有位置重複之數據點(值相同或不同),實測皆可算出。

### 時限

`opt.timeout` 為執行 `kriging.exe` 之時限(毫秒),未給為不限時。只計 `kriging.exe` 之執行,不含首次下載;`kriging.exe` 為單檔執行檔,少量數據點之一次執行(大半為啟動)實測約 2 秒,電腦忙碌時 5 至 8 秒,請預留。逾時即終止 `kriging.exe` 及其子行程,並刪除本次之暫存檔。`kriging.exe` 每次執行會解壓約 50 至 150 MB,放在作業系統暫存資料夾內本次專用之資料夾(`wsemi-exec-*`),正常結束與逾時皆於回覆前刪除;逾時後 `kriging.exe` 約 3 秒內未能結束者(如電腦忙碌時)先 reject,待其結束才刪除。其內之檔被占用而約 2 秒內刪不掉,或呼叫端行程先於 `kriging.exe` 結束者,該資料夾會留下;reject 之後才被結束之 `kriging.exe` 若已寫出輸出檔,該檔(`w-kriging_fpOut_*.json`)亦會留在作業系統暫存資料夾,可自行刪除。給了而無效(`0`、負數、`Infinity`、`'10s'` 等)或讀取拋錯者 reject,不改為不限時。

```alias
let r = await WKriging(psSrc, psTar, { timeout: 60000 })
```

### 執行檔失敗時之訊息

`kriging.exe` 未能執行或未能算出結果時，`WKriging` 以下列字串 reject，不另輸出至主控台，需要記錄者請自行於 `catch` 內處理：

| 訊息 | 情形 |
|---|---|
| `code[離開碼]: 執行檔之輸出` | `kriging.exe` 以非 0 離開碼結束(如檔案毀損、執行中被其他程式終止；後者之輸出可能為空) |
| `spawn[錯誤碼]: operation failed (code 錯誤碼)` | 無法啟動(如 `ENOENT` 為檔案不存在，`UNKNOWN` 常為不是有效之執行檔) |
| `tmpFolder[錯誤碼]: can not create a temporary folder for the child process` | 無法於作業系統暫存資料夾建立本次專用之資料夾，`kriging.exe` 未啟動 |
| `output[其值] is not an array` | `kriging.exe` 已結束而沒有可用之輸出(其值可能為空) |

- 訊息內來自 `kriging.exe` 之文字為單行：換行等空白壓成一個空白、其餘控制字元換成 `?`，憑證(網址內之帳密、`password=` 等)遮蔽，超過 200 個字元者截斷並接 `...`；檔案路徑不遮蔽。

## Breaking changes

### 執行檔失敗時之訊息與點陣列之長度(晚於 1.0.112;有效輸入之內插結果與先前相同)

| 情形 | 先前 | 現在 | 該怎麼改 |
|---|---|---|---|
| `kriging.exe` 執行失敗 | 於主控台輸出 `execProcess catch …`，並 reject | 只 reject，不輸出至主控台 | 靠主控台輸出得知失敗者，改於 `catch` 內自行記錄 |
| 上列之 reject 字串 | 前綴後為換行(`code[1]:\n…`)，內容為執行檔輸出之原文，可能為多行、不限長度 | 單行(`code[1]: …`)，遮蔽憑證，超過 200 個字元者截斷(見〈執行檔失敗時之訊息〉) | 以整串比對或依換行拆解者，改看前綴 `code[`、`spawn[` |
| `output[…] is not an array` 內之值 | 原文 | 同上之整理 | 同上 |
| 輸入檔已寫入而建不出本次專用之暫存資料夾(少見) | 不建該資料夾，`kriging.exe` 照常啟動 | `kriging.exe` 不啟動，reject `tmpFolder[錯誤碼]: …`；輸入檔寫不進去者仍為 `failed to write the input file` | 依訊息判斷者加此前綴 |
| `psSrc`、`psTar` 為 `Proxy` 包住之陣列，其 `length` 少於實際之點數 | 只取前幾點計算而不報錯 | reject `psSrc is not an array`、`psTar is not an object or array` | 使 `length` 回傳實際點數，或以 `Array.from` 複製後再傳入 |

- `kriging.exe` 之解壓資料夾(`_MEI*`)由作業系統暫存資料夾改放其內之 `wsemi-exec-*`；依舊位置清理或監看者須同改。

### 單一內插點之判定與點陣列之長度(晚於 1.0.111;有效輸入之內插結果與先前相同)

| 情形 | 先前 | 現在 | 該怎麼改 |
|---|---|---|---|
| `psTar` 為單一點物件而帶 `Symbol.toStringTag`(如 `{ x: 1, y: 2, [Symbol.toStringTag]: 'Point' }`) | reject `psTar is not an object or array` | 為有效之點,與放在陣列內者相同 | 無須修改 |
| `psSrc`、`psTar` 為 `Proxy` 包住之陣列,其 `length` 不是 0 至 4294967295 之整數(如 `'3'`) | 依轉換後之長度取點,可能只取到部分之點而不報錯 | reject `psSrc is not an array`、`psTar is not an object or array` | 使 `length` 回傳數字,或以 `Array.from` 複製後再傳入 |

- 欄位鍵名重複(`invalid opt.<鍵名>: …`)之檢查先於讀取各點:被拒絕時不讀取陣列之任何元素。

### 點、欄位鍵名與無法計算之結果(晚於 1.0.110;有效輸入之內插結果與先前相同,下列只影響先前即有疑義之輸入)

| 情形 | 先前 | 現在 | 該怎麼改 |
|---|---|---|---|
| 點為字串、函數、類別實例、型別陣列(如 `Float64Array`) | 能取到數值者照算(字串 `'123'` 被當成 x=1、y=2、z=3) | 視為無效點,整批 reject | 改給一般物件或陣列,如 `{ x: p.x, y: p.y, z: p.z }`、`Array.from(p)` |
| `psSrc` 為 `[]` | `psSrc is not an array` | `invalid psSrc: must be a non-empty array of points` | 依訊息字串判斷者改字串 |
| `psTar` 為 `[]` | `psTar is not an object or array` | `invalid psTar: must be a point or a non-empty array of points`(仍為 reject,不回傳 `[]`) | 同上;沒有內插點時請不要呼叫 |
| 只有一個元素而該元素無效(如 `[{}]`、`[null]`),或 `psTar` 為 `{}` | `… is not an array`、`… is not an object or array` | 與多個元素者相同:`invalid psSrc[0]: …`、`invalid psTar[0]: …`、`invalid psTar: …` | 同上 |
| 讀取某一點時拋錯 | 以該錯誤物件 reject | 視為無效點,以固定字串 reject | 接錯誤物件者改接字串 |
| `opt.keyX` 等為 `'c.x'`、`'a[0]'` 而資料為巢狀(`{ c: { x: 1 } }`) | 解析為路徑而取得內層之值 | 只取名稱恰為 `'c.x'` 之自有屬性,巢狀者為無效點 | 先攤平資料再傳入;名稱本身含 `.` 或 `[]` 之扁平資料不受影響 |
| 點物件缺鍵名欄位而有 `0`～`3` 之鍵(`{ 0: 1, 1: 2, 2: 3 }`) | 以索引鍵取值 | 無效點 | 改給陣列,或以 `opt.keyX` 等指定鍵名 |
| 點為陣列而 `opt.keyX` 等為索引字串(如 `'1'`) | 依該索引換欄 | 陣列一律依位置取值,`keyX` 等只決定回傳之欄位名 | 先調換陣列各欄之順序 |
| `opt.keyX`、`keyY`、`keyZ`、`keyV` 同名(含與未給者之預設同名) | 照算,而回傳之欄位互相覆寫(少一欄),或報成某點無效 | reject `invalid opt.<鍵名>: must be different from the other field names` | 四者給不同名稱;只用到二維者若改名撞到 `'v'`,另給 `keyV` 一個不同之名稱 |
| 只給 `keyZ: 'v'`(二維資料之觀測值欄名為 `v`) | 被當成三維而 reject,或以三維計算 | 固定視為二維,觀測值取自 `v`;點陣列有有效之第四個元素者為三維,reject `invalid opt.keyZ: must be different from the other field names` | 三維之點陣列要改回傳欄名時,四鍵皆給不同名稱 |
| `opt.variogram_model` 為不支援之名稱(如 `'abc'`、`'Gaussian'`) | resolve,各內插點皆為 `0`,不警告 | 視為未給,以預設之 `exponential` 計算;`opt.debug: true` 時警告 | 改給〈適用〉所列六種之一,大小寫須相符 |
| `kriging.exe` 輸出 `NaN`、`Infinity` 或 `-Infinity` | reject `output[] is not an array` | reject `can not compute with the given points: …` | 依訊息字串判斷者改字串 |
| `kriging.exe` 輸出 `null`,或輸出之筆數少於內插點 | resolve,該內插點之估計值(`keyZ` 或 `keyV` 之欄位)為 `null` | 同上,整批 reject | 依估計值是否為 `null` 判斷者,改為接 reject 之錯誤 |

- 新增 `opt.timeout`(見〈時限〉),未給時行為不變。

### 錯誤訊息與暫存檔名改用 wsemi 之函數(晚於 1.0.103)

- **取不到 `kriging.exe` 之字串 reject** 改為 `ensureBins()` 所拒絕之錯誤物件之 `rejectText`,格式同前(`[錯誤碼] 訊息`),離線缺檔(`E_OFFLINE_MISSING`)之字串逐字相同。下列與先前不同:
  - 訊息原為多行者(下載類錯誤如 `E_HTTP`、`E_NETWORK`、`E_HASH_MISMATCH`、`E_SIZE_MISMATCH`、下載時之 `E_FS`,其訊息帶 `hint:`、`note:` 等行)併為一行,換行改為一個空白,文字不變。
  - 非 `ensureBins()` 所建之拋出值(正常使用不應發生)改為固定之 `[E_UNKNOWN] operation failed`,不再回顯其訊息或內容(診斷訊息不帶原生內容)。
- **暫存交換檔之檔名**由 `_<id>_fpIn.json`、`_<id>_fpOut.json` 改為 `w-kriging_fpIn_<pid>.<8 碼>.json`、`w-kriging_fpOut_<pid>.<8 碼>.json`(仍寫於作業系統暫存資料夾、執行後刪除);依舊檔名樣式清理或辨識殘檔者須同改。

### 輸入檢測(2026-12-06;自此版起,有效輸入之內插結果與先前逐位相同,下列只影響先前即有疑義之輸入)

- **點之 `x`、`y`、`z`、`v` 須為有效數字**:有限之數字,或十進位數字字串(可帶頭尾空白、正負號、小數點、科學記號,如 `' 12 '`、`'-.5'`、`'1e3'`),轉為數值後才交給 `kriging.exe`。先前以「定義上是數字」判定,`Infinity` 被夾成 `1.7976931348623157e+308`、`'Infinity'` 同、`'0x10'` 變成 16、`'0b11'` 變成 3、`'1e-400'`(下溢)變成 0,皆照送;現在這些值(以及 `NaN`、標記字串如 `'-'`、`''`、`null`、缺欄、布林、物件、BigInt、`'1e400'`)皆為無效。
- **任一點無效即整批 reject**,不略過該點(數據點略過會靜默改變全部內插值;內插點略過會使回傳與輸入無法逐筆對位):reject 為字串,訊息為固定詞彙、不含輸入值,如 `invalid psSrc[3]: must be a point with valid x, y and z`(三維為 `x, y, z and v`)、`invalid psTar[0]: must be a point with valid x and y`(三維為 `x, y and z`;`psTar` 為單一點物件時不帶索引)。檢查先於取得 `kriging.exe` 與寫暫存檔,不會起 `kriging.exe`(先前無效點會送進 `kriging.exe` 而只得 `output[] is not an array`)。
- **維度由全部數據點判定**:任一數據點有有效之 `v` 即為三維,此時每個數據點皆須有 `x`、`y`、`z`、`v`;全部數據點皆無有效之 `v` 為二維。先前只看第一個點,三維資料之首點缺 `v`(缺欄、`'-'`、`null` 等)時整批靜默當二維(把 `z` 座標當觀測值、`v` 全部丟棄),現在於該點 reject。二維資料之點帶非數字之 `v`(如 `''`、`'abc'`)仍為二維;但二維資料中只有部分點帶有效之數值 `v` 者,現視為三維而於缺 `v` 之點 reject。
- **`opt.nlags`** 須為不小於 1 之整數(整數字串如 `'5'` 亦可,轉為數值);`0`、負數、小數(先前 `2.7` 取整為 3)、`Infinity`(先前夾成 `1.797e+308`)、`'0x10'`(先前為 16)、非數字等視為未給,改用預設 `9`。
- **`opt` 之讀取**:`opt` 須為一般物件,只讀其自有屬性;非一般物件(陣列、函數、類別實例、自訂原型之物件、已撤銷之 `Proxy`)整份視為未給,全部採預設(先前會讀其鍵,已撤銷之 `Proxy` 則使 `WKriging` 以 `TypeError` reject);鍵之值非預期(如 `keyX` 不是非空字串、`variogram_model` 為數字)或讀取拋錯時該鍵採預設,不報錯;`opt.timeout` 例外,給了而無效或讀取拋錯者 reject(見〈時限〉)。新增 `opt.debug`(布林,預設 `false`)與 `opt.funLog`:`debug` 為 `true` 時,鍵之值非預期而改用預設會輸出一則固定詞彙之警告(不含值),出口為 `funLog`(未給則 `console.warn`)。每個行程同一鍵只警告一次,且警告總數以 256 則為上限(與同行程其他使用 `wsemi` 之程式共用),達上限後不再警告。
- **暫存輸入檔寫入失敗**時以字串 reject(`failed to write the input file`,帶系統錯誤碼時為 `[錯誤碼] failed to write the input file`,不含路徑),與其餘 reject 同為字串;先前以 `Error` 物件 reject,訊息含暫存檔路徑。

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-kriging/global.html).
