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
| WKriging | psSrc, psTar, [opt], [opt.debug], [opt.funLog], [opt.keyX], [opt.keyY], [opt.keyZ], [opt.keyV], [opt.variogram_model], [opt.nlags] | Kriging內外插值，支援2D與3D |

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
  - `W_BIN_OFFLINE=1`：不連網，只用快取與鏡像；缺檔時 reject 帶 `code === 'E_OFFLINE_MISSING'` 之錯誤，其訊息只列缺哪個檔(檔名)與準備方法，不帶路徑與 sha256；缺檔之 sha256、大小、應放之位置(`cachePath` 為快取內之完整路徑，有設鏡像時另有 `mirrorPath`)與來源網址在錯誤物件之 `err.missing[]`(見下)。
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
取自 `g-2d.mjs`。注意:計算失敗時不會 reject,目標點回傳 `0`(例如各觀測值全部相同)。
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

## Breaking changes

### 錯誤訊息與暫存檔名改用 wsemi 之函數(晚於 1.0.103)

- **取不到 `kriging.exe` 之字串 reject** 改為 `ensureBins()` 所拒絕之錯誤物件之 `rejectText`,格式同前(`[錯誤碼] 訊息`),離線缺檔(`E_OFFLINE_MISSING`)之字串逐字相同。下列與先前不同:
  - 訊息原為多行者(下載類錯誤如 `E_HTTP`、`E_NETWORK`、`E_HASH_MISMATCH`、`E_SIZE_MISMATCH`、下載時之 `E_FS`,其訊息帶 `hint:`、`note:` 等行)併為一行,換行改為一個空白,文字不變。
  - 非 `ensureBins()` 所建之拋出值(正常使用不應發生)改為固定詞彙 `operation failed`(前綴為其錯誤碼或 `[E_UNKNOWN]`),不再回顯其訊息或內容(診斷訊息不帶原生內容)。
- **暫存交換檔之檔名**由 `_<id>_fpIn.json`、`_<id>_fpOut.json` 改為 `w-kriging_fpIn_<pid>.<8 碼>.json`、`w-kriging_fpOut_<pid>.<8 碼>.json`(仍寫於作業系統暫存資料夾、執行後刪除);依舊檔名樣式清理或辨識殘檔者須同改。

### 輸入檢測(2026-12-06;自此版起,有效輸入之內插結果與先前逐位相同,下列只影響先前即有疑義之輸入)

- **點之 `x`、`y`、`z`、`v` 須為有效數字**:有限之數字,或十進位數字字串(可帶頭尾空白、正負號、小數點、科學記號,如 `' 12 '`、`'-.5'`、`'1e3'`),轉為數值後才交給 `kriging.exe`。先前以「定義上是數字」判定,`Infinity` 被夾成 `1.7976931348623157e+308`、`'Infinity'` 同、`'0x10'` 變成 16、`'0b11'` 變成 3、`'1e-400'`(下溢)變成 0,皆照送;現在這些值(以及 `NaN`、標記字串如 `'-'`、`''`、`null`、缺欄、布林、物件、BigInt、`'1e400'`)皆為無效。
- **任一點無效即整批 reject**,不略過該點(數據點略過會靜默改變全部內插值;內插點略過會使回傳與輸入無法逐筆對位):reject 為字串,訊息為固定詞彙、不含輸入值,如 `invalid psSrc[3]: must be a point with valid x, y and z`(三維為 `x, y, z and v`)、`invalid psTar[0]: must be a point with valid x and y`(三維為 `x, y and z`;`psTar` 為單一點物件時不帶索引)。檢查先於取得 `kriging.exe` 與寫暫存檔,不會起 `kriging.exe`(先前無效點會送進 `kriging.exe` 而只得 `output[] is not an array`)。
- **維度由全部數據點判定**:任一數據點有有效之 `v` 即為三維,此時每個數據點皆須有 `x`、`y`、`z`、`v`;全部數據點皆無有效之 `v` 為二維。先前只看第一個點,三維資料之首點缺 `v`(缺欄、`'-'`、`null` 等)時整批靜默當二維(把 `z` 座標當觀測值、`v` 全部丟棄),現在於該點 reject。二維資料之點帶非數字之 `v`(如 `''`、`'abc'`)仍為二維;但二維資料中只有部分點帶有效之數值 `v` 者,現視為三維而於缺 `v` 之點 reject。
- **`opt.nlags`** 須為不小於 1 之整數(整數字串如 `'5'` 亦可,轉為數值);`0`、負數、小數(先前 `2.7` 取整為 3)、`Infinity`(先前夾成 `1.797e+308`)、`'0x10'`(先前為 16)、非數字等視為未給,改用預設 `9`。
- **`opt` 之讀取**:`opt` 須為一般物件,只讀其自有屬性;非一般物件(陣列、函數、類別實例、自訂原型之物件、已撤銷之 `Proxy`)整份視為未給,全部採預設(先前會讀其鍵,已撤銷之 `Proxy` 則使 `WKriging` 以 `TypeError` reject);鍵之值非預期(如 `keyX` 不是非空字串、`variogram_model` 為數字)或讀取拋錯時該鍵採預設,不報錯。新增 `opt.debug`(布林,預設 `false`)與 `opt.funLog`:`debug` 為 `true` 時,鍵之值非預期而改用預設會輸出一則固定詞彙之警告(不含值,同一鍵每行程一次),出口為 `funLog`(未給則 `console.warn`)。
- **暫存輸入檔寫入失敗**時以字串 reject(`failed to write the input file`,帶系統錯誤碼時為 `[錯誤碼] failed to write the input file`,不含路徑),與其餘 reject 同為字串;先前以 `Error` 物件 reject,訊息含暫存檔路徑。

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-kriging/global.html).
