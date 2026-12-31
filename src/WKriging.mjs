import fs from 'fs'
import os from 'os'
import path from 'path'
import process from 'process'
import get from 'lodash-es/get.js'
import each from 'lodash-es/each.js'
import genTmpFilePath from 'wsemi/src/genTmpFilePath.mjs'
import str2b64 from 'wsemi/src/str2b64.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import cstr from 'wsemi/src/cstr.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import fsWriteText from 'wsemi/src/fsWriteText.mjs'
import fsReadText from 'wsemi/src/fsReadText.mjs'
import fsReadJson from 'wsemi/src/fsReadJson.mjs'
import fsDeleteFolderSafe from 'wsemi/src/fsDeleteFolderSafe.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import execProcess from 'wsemi/src/execProcess.mjs'
import ensureBins from './ensureBins.mjs'


//fnExe, kriging執行檔名稱
let fnExe = 'kriging.exe'


//MSG_WRITE, 暫存輸入檔寫入失敗之固定訊息(不含路徑與原錯誤訊息)
let MSG_WRITE = 'failed to write the input file'


//MSG_BINS_FAIL, 取不到kriging.exe而拒絕值未附rejectText(非wsemi所建之拋出值)時之固定詞彙(不回顯其內容)
let MSG_BINS_FAIL = '[E_UNKNOWN] operation failed'


//MSG_TIMEOUT, 執行kriging.exe逾opt.timeout之固定訊息(不含所給之毫秒數)
let MSG_TIMEOUT = '[E_TIMEOUT] kriging.exe did not finish within opt.timeout'


//MSG_NOT_FINITE, kriging.exe之輸出含非有限數(NaN、Infinity、null)之固定訊息, 即此組資料無法計算
let MSG_NOT_FINITE = 'can not compute with the given points: kriging.exe returned a value that is not a finite number'


//OPT_KEYS、KEYS_DEF, 欄位鍵之opt鍵名與其預設, 依序為x、y、z、v
let OPT_KEYS = ['keyX', 'keyY', 'keyZ', 'keyV']
let KEYS_DEF = ['x', 'y', 'z', 'v']


//MODELS, kriging.exe所支援之變異圖模式, 首個以外者依pykrige之列序; 預設為exponential
let MODELS = ['exponential', 'linear', 'power', 'gaussian', 'spherical', 'hole-effect']


function isWindows() {
    return process.platform === 'win32'
}


//LEN_MAX, 陣列長度之上限
let LEN_MAX = 2 ** 32 - 1


//lenOf, 取點陣列之點數: 非陣列、不可讀(已撤銷之Proxy等)、長度不可用(陣列Proxy所給之length非0至LEN_MAX之整數, 如數字字串)者回null; length只讀一次, 不讀各點
function lenOf(ps) {
    try {
        if (!Array.isArray(ps)) { //不用isearr: 其對空陣列與只有一個空元素之陣列(如[{}]、[null])回false
            return null
        }
        let n = ps.length
        return Number.isInteger(n) && n >= 0 && n <= LEN_MAX ? n : null
    }
    catch (err) {
        return null
    }
}


//gps, 取點陣列前n點之快照(n為lenOf所得): 各元素只讀一次, 讀取拋錯者以undefined代之(其後判為無效點, 不外拋)
function gps(ps, n) {
    let rs = new Array(n).fill(undefined)
    for (let i = 0; i < n; i++) {
        try {
            rs[i] = ps[i]
        }
        catch (err) {}
    }
    return rs
}


//gv, 取點之x,y,z,v(無效者為null; 讀取拋錯者四者皆為null): n為需要之欄位數(2為x,y; 3加z; 4加v), 未需要者不讀取; 物件點之v與z同鍵名者(見is2dByKey)不另讀v
//點須為陣列(依位置取值, 不讀鍵名)或一般物件(以鍵名直接取自有屬性, 不把含'.'、'[]'之鍵名解析為路徑, 不取繼承鍵), 其餘(字串、數字、函數、類別實例、型別陣列等)皆為無效點
//檢測之值即使用之值: 每欄只讀一次, 以isenum判定(有限數或十進位數字字串; 不收Infinity、NaN、'Infinity'、'0x10'、'0b11'、標記字串、布林), 其後一律用Number取值(輸入參數之檢測機制K4)
function gv(p, keys, n) {
    try {
        let isA = Array.isArray(p)
        let r = [null, null, null, null]
        if (isA || isPlainObj(p)) {
            for (let i = 0; i < n; i++) {
                if (i === 3 && !isA && keys[3] === keys[2]) {
                    break
                }
                let key = isA ? i : keys[i]
                let a = Object.prototype.hasOwnProperty.call(p, key) ? p[key] : null
                if (isenum(a)) {
                    r[i] = Number(a)
                }
            }
        }
        return { x: r[0], y: r[1], z: r[2], v: r[3] }
    }
    catch (err) {
        return { x: null, y: null, z: null, v: null }
    }
}


//gkc, 查欄位鍵之名稱是否重複, 回傳其opt鍵名(無重複為''): 四鍵(含未給而取之預設)中, 使用端明給之鍵與任一其他鍵同名者即為重複(輸出之欄位會互相覆寫);
//惟只給keyZ而其值恰為keyV之預設'v'者不算(二維資料之觀測值欄名為v, 見is2dByKey). given為明給之鍵名(未給或無效者為null), keys為實際採用之鍵名
function gkc(given, keys) {
    for (let i = 0; i < given.length; i++) {
        if (given[i] === null) {
            continue
        }
        for (let j = 0; j < keys.length; j++) {
            let isObsV = i === 2 && j === 3 && given[3] === null
            if (j !== i && keys[j] === keys[i] && !isObsV) {
                return OPT_KEYS[i]
            }
        }
    }
    return ''
}


//clearExtracted, 清除被強制終止之kriging.exe所留之解壓資料夾: 其為PyInstaller單檔, 執行時解壓至作業系統暫存資料夾之_MEI<pid><1碼數字>, 正常結束時自行刪除, 被終止時會留下(約50至150MB);
//只刪本次行程之pid且於本次起動之後才建立者(t0為起動前之時刻), 其他行程所用者不動; 刪不掉者略過(同其他暫存檔)
function clearExtracted(pid, t0) {
    try {
        let fd = process.env.TMP || os.tmpdir() //Windows之GetTempPath依序取TMP、TEMP, os.tmpdir()則先取TEMP
        let re = new RegExp(`^_MEI${pid}\\d$`)
        for (let fn of fs.readdirSync(fd)) {
            let fp = path.join(fd, fn)
            if (re.test(fn) && fs.statSync(fp).birthtimeMs >= t0) {
                fsDeleteFolderSafe(fp, { retries: 8 })
            }
        }
    }
    catch (err) {}
}


/**
 * Kriging內外插值，支援2D與3D
 *
 * @param {Array} psSrc 輸入二維座標加觀測數據點陣列，為[{x:x1,y:y1,z:z1},{x:x2,y:y2,z:z2},...]點物件之陣列，或可為[[x1,y1,z1],[x2,y2,z2],...]點陣列之陣列，亦可支援三維座標加觀測數據點陣列，為[{x:x1,y:y1,z:z1,v:v1},{x:x2,y:y2,z:z2,v:v2},...]點物件之陣列，或可為[[x1,y1,z1,v1],[x2,y2,z2,v2],...]點陣列之陣列。點須為一般物件或陣列：點物件以opt.keyX等鍵名直接取其自有屬性(鍵名含'.'、'[]'者亦視為單一鍵名，不解析為路徑)，點陣列依位置取值(不讀鍵名)，字串、數字、函數、類別實例、型別陣列等皆為無效點。點之各欄位(x、y、z、v)須為有效數字：有限之數字或十進位數字字串(可帶頭尾空白、正負號、小數點、科學記號，如' 12 '、'-.5'、'1e3')，轉為數值後才交給kriging.exe；Infinity、-Infinity、NaN、'Infinity'、'0x10'(十六進位、二進位與八進位寫法)、標記字串('-'、'NP'、'')、null、布林、物件、BigInt皆為無效。維度判定：任一數據點有有效之v即為三維，三維時每個數據點皆須有x、y、z、v，缺v者不會被靜默當成二維；全部數據點皆無有效之v為二維，每個數據點須有x、y、z；只給opt.keyZ且為'v'者固定為二維(見opt.keyZ)。任一數據點之必要欄位無效，整批reject；空陣列亦reject
 * @param {Array|Object} psTar 輸入二維座標點陣列或點物件，為[{x:x1,y:y1},{x:x2,y:y2},...]點物件之陣列，或{x:x1,y:y1}點物件，亦可支援三維座標點陣列或點物件，為[{x:x1,y:y1,z:z1},{x:x2,y:y2,z:z2},...]點物件之陣列，或{x:x1,y:y1,z:z1}點物件。欄位須為有效數字(定義同psSrc)，二維需x、y，三維(依psSrc判定)需x、y、z，任一內插點之必要欄位無效，整批reject(回傳須與內插點逐筆對位，不略過)；空陣列亦reject，不回傳空結果
 * @param {Object} [opt={}] 輸入設定物件，須為一般物件，非一般物件(陣列、函數、類別實例等)視為未給而全部採預設，各鍵之值非預期亦視為未給而採預設(不報錯；惟timeout給了而無效或讀取拋錯、欄位鍵名重複者reject)，預設{}
 * @param {Boolean} [opt.debug=false] 輸入是否於opt之鍵非預期而改用預設時輸出警告(警告只含鍵名與預設，不含值；每個行程同一鍵只警告一次，且與同行程其他使用wsemi之程式共用總數上限256則，達上限後不再警告)布林值，須恰為true才生效，預設false
 * @param {Function} [opt.funLog=null] 輸入警告輸出函數，格式為(msg, { fn, reason, key })=>{}，僅opt.debug為true時有用，未給則用console.warn，預設null
 * @param {String} [opt.keyX='x'] 輸入點物件之x欄位字串，為座標，亦為回傳物件之欄位名，預設'x'。keyX、keyY、keyZ、keyV(含未給而取之預設)不可同名，否則回傳之欄位會互相覆寫，故reject固定詞彙`invalid opt.鍵名: must be different from the other field names`(點陣列亦同)；唯一例外見keyZ
 * @param {String} [opt.keyY='y'] 輸入點物件之y欄位字串，為座標，預設'y'
 * @param {String} [opt.keyZ='z'] 輸入點物件之z欄位字串，若為二維則為觀測值，若為三維則為座標，預設'z'。只給keyZ而未給keyV，且其值恰為keyV之預設'v'者，視為二維資料且觀測值欄名為v，不另讀第四欄；點陣列有有效之第四個元素者為三維，此時z座標與估計值同欄名，故以上述固定詞彙reject
 * @param {String} [opt.keyV='v'] 輸入點物件之v欄位字串，為三維之觀測值，預設'v'
 * @param {String} [opt.variogram_model='exponential'] 輸入變異圖模式字串，可選'linear'、'power'、'gaussian'、'spherical'、'exponential'、'hole-effect'，其定義詳見pykrige，未列於此者視同未給而用預設(opt.debug為true時提示)，預設'exponential'
 * @param {Integer} [opt.nlags=9] 輸入變異圖統計直條圖數量整數，其定義詳見pykrige，須為不小於1之整數(整數字串如'5'亦可，轉為數值)，0、負數、小數(如2.7)、Infinity、非數字等視為未給，預設9
 * @param {Number} [opt.timeout=null] 輸入執行kriging.exe之時限毫秒數，須為大於0且不大於2147483647之有效數字(數字字串亦可)，只計kriging.exe之執行，不含取得kriging.exe之時間；逾時即終止kriging.exe及其子行程、刪除本次之暫存檔，並reject固定詞彙`[E_TIMEOUT] kriging.exe did not finish within opt.timeout`；給了而無效(0、負數、Infinity、非數字等)或讀取拋錯者reject`invalid opt.timeout: must be a number of milliseconds greater than 0 and at most 2147483647`，不改用預設；未給(undefined、null)為不限時，預設null
 * @returns {Promise} 回傳Promise，resolve回傳成功訊息，reject回傳錯誤訊息(一律為字串；psSrc、psTar之點無效時為固定詞彙`invalid psSrc[索引]: must be a point with valid x, y and z`(三維為`x, y, z and v`)與`invalid psTar[索引]: must be a point with valid x and y`(三維為`x, y and z`；psTar為單一點物件時不帶索引)，不含輸入值，先於取得kriging.exe與寫檔，不起kriging.exe；psSrc非陣列為`psSrc is not an array`，psTar非物件亦非陣列為`psTar is not an object or array`，空陣列為`invalid psSrc: must be a non-empty array of points`與`invalid psTar: must be a point or a non-empty array of points`；kriging.exe之輸出含非有限數(此組資料無法計算，如linear模式配極遠之內插點)時為固定詞彙`can not compute with the given points: kriging.exe returned a value that is not a finite number`；kriging.exe內部計算失敗(如各觀測值全部相同)者不reject，各內插點之估計值為0；暫存之輸入檔寫入失敗時為固定詞彙`failed to write the input file`(帶系統錯誤碼時為`[錯誤碼] failed to write the input file`)，不帶路徑；取不到kriging.exe時為ensureBins()之錯誤物件之rejectText，即`[錯誤碼] 說明`，離線缺檔(E_OFFLINE_MISSING)之說明只含檔名與固定之準備說明，不帶路徑與sha256，應放之位置請呼叫WKriging.ensureBins()讀其錯誤之err.missing[]之cachePath與mirrorPath；拒絕值未附rejectText者為固定詞彙`[E_UNKNOWN] operation failed`)
 * @example
 *
 * async function test2d1() {
 *
 *     let psSrc = [
 *         {
 *             x: -0.1, y: -0.1, z: 0
 *         },
 *         {
 *             x: 1, y: 0, z: 0
 *         },
 *         {
 *             x: 1, y: 1, z: 10
 *         },
 *         {
 *             x: 0, y: 1, z: 0
 *         },
 *     ]
 *     let psTar = [
 *         { x: 0.1, y: 0.95 },
 *     ]
 *     let opt = {
 *         variogram_model: 'gaussian',
 *         nlags: 9,
 *     }
 *
 *     let r = await WKriging(psSrc, psTar, opt)
 *     console.log('test2d1', r)
 *     // => test2d [ { x: 0.1, y: 0.95, z: 1.8997805977145759 } ]
 *
 * }
 * test2d1()
 *     .catch((err) => {
 *         console.log('catch', err)
 *     })
 *
 * async function test2d2() {
 *
 *     let psSrc = [{ x: 243, y: 206, z: 95 }, { x: 233, y: 225, z: 146 }, { x: 21, y: 325, z: 22 }, { x: 953, y: 28, z: 223 }, { x: 1092, y: 290, z: 39 }, { x: 744, y: 200, z: 191 }, { x: 174, y: 3, z: 22 }, { x: 537, y: 368, z: 249 }, { x: 1151, y: 371, z: 86 }, { x: 814, y: 252, z: 125 }]
 *
 *     let psTar = [{
 *         x: 243,
 *         y: 205,
 *     }]
 *
 *     let opt = {
 *         variogram_model: 'exponential',
 *         nlags: 9,
 *     }
 *
 *     let r = await WKriging(psSrc, psTar, opt)
 *     console.log('test2d2', r)
 *     // => test2d [ { x: 243, y: 205, z: 94.89492366904084 } ]
 *
 * }
 * test2d2()
 *     .catch((err) => {
 *         console.log('catch', err)
 *     })
 *
 * async function test3d1() {
 *
 *     let psSrc = [
 *         {
 *             x: -0.1, y: -0.1, z: -0.1, v: 0
 *         },
 *         {
 *             x: 1, y: 0, z: 0, v: 0
 *         },
 *         {
 *             x: 1, y: 1, z: 0, v: 0
 *         },
 *         {
 *             x: 0, y: 0, z: 1, v: 0
 *         },
 *         {
 *             x: 1, y: 0, z: 1, v: 0
 *         },
 *         {
 *             x: 1, y: 1, z: 1, v: 10
 *         },
 *     ]
 *     let psTar = [
 *         {
 *             x: 0.1, y: 0.1, z: 0.95
 *         },
 *     ]
 *     let opt = {
 *         variogram_model: 'gaussian',
 *         nlags: 9,
 *     }
 *
 *     let r = await WKriging(psSrc, psTar, opt)
 *     console.log('test3d1', r)
 *     // => test3d [ { x: 0.1, y: 0.1, z: 0.95, v: 1.666666666666666 } ]
 *
 * }
 * test3d1()
 *     .catch((err) => {
 *         console.log('catch', err)
 *     })
 *
 */
async function WKriging(psSrc, psTar, opt = {}) {
    let errTemp = null

    //isWindows
    if (!isWindows()) {
        return Promise.reject('operating system is not windows')
    }

    //檢查之次序: 兩個點參數之種類與是否為空 → opt之欄位鍵名 → 各數據點 → 各內插點 → opt.timeout, 同時有多項錯誤時報最前者; 鍵名有誤者不讀取任何點

    //nSrc, 數據點數
    let nSrc = lenOf(psSrc)
    if (nSrc === null) {
        return Promise.reject('psSrc is not an array')
    }
    if (nSrc === 0) {
        return Promise.reject('invalid psSrc: must be a non-empty array of points')
    }

    //nTar, 內插點數; isOne, 給單一點物件: 一般物件之判定同gv(isPlainObj, 不看Symbol.toStringTag), 其他物件(isobj, 如類別實例)於下方判為無效點, 其餘不是物件
    let nTar = lenOf(psTar)
    let isOne = nTar === null
    if (isOne && !isPlainObj(psTar) && !isobj(psTar)) {
        return Promise.reject('psTar is not an object or array')
    }
    if (nTar === 0) {
        return Promise.reject('invalid psTar: must be a point or a non-empty array of points')
    }

    //rd, 讀opt之函數(opt須為一般物件, 非一般物件或鍵之值非預期者視為未給而改用預設; opt.debug為true時輸出警告, 輸入參數之檢測機制K3、V4)
    let rd = getOptReader('w-kriging WKriging', opt)

    //given, 使用端明給之欄位鍵名(未給或非預期者為null); keys, 實際採用之欄位鍵名
    let given = OPT_KEYS.map((k, i) => rd(k, null, isestr, 'a non-empty string', `'${KEYS_DEF[i]}'`))
    let keys = given.map((v, i) => (v === null ? KEYS_DEF[i] : v))
    let [keyX, keyY, keyZ, keyV] = keys

    //check, 欄位鍵名重複者拒絕(先於讀點與取得執行檔): 輸出物件之欄位會互相覆寫, 座標或估計值靜默遺失; 訊息只寫哪一鍵, 不回顯名稱
    let kc = gkc(given, keys)
    if (kc !== '') {
        return Promise.reject(`invalid opt.${kc}: must be different from the other field names`)
    }

    //is2dByKey, 只給keyZ且為keyV之預設'v'(其餘同名者已於上方拒絕): 二維資料而觀測值欄名為v; 陣列點有第四個元素者為三維, 於下方拒絕
    let is2dByKey = keyZ === keyV

    //ptsSrc、ptsTar, 數據點與內插點之快照, 給單一點物件者包成陣列
    let ptsSrc = gps(psSrc, nSrc)
    let ptsTar = isOne ? [psTar] : gps(psTar, nTar)

    //rsSrc, 逐點取x,y,z,v(無效者為null)
    let rsSrc = ptsSrc.map((p) => gv(p, keys, 4))

    //dtype, 任一數據點有有效之v即為3d(3d時各點須皆有v, 缺v者於下方被拒, 不再只看首點而把整批靜默當2d), 全部數據點皆無有效之v為2d
    let dtype = '2d'
    each(rsSrc, (r) => {
        if (r.v !== null) {
            dtype = '3d'
        }
    })

    //check, 三維之陣列點只給keyZ且為'v'者, 回傳之z座標與估計值同欄名而遺失其一, 訊息同鍵名重複者
    if (dtype === '3d' && is2dByKey) {
        return Promise.reject('invalid opt.keyZ: must be different from the other field names')
    }

    //arrSrc, 數據點之x,y,z(3d另加v)須皆為有效數字, 否則整批reject(先於取得執行檔與寫檔, 不把無效值送進kriging.exe)
    let arrSrc = []
    for (let i = 0; i < rsSrc.length; i++) {
        let r = rsSrc[i]
        if (r.x === null || r.y === null || r.z === null || (dtype === '3d' && r.v === null)) {
            return Promise.reject(`invalid psSrc[${i}]: must be a point with valid ${dtype === '3d' ? 'x, y, z and v' : 'x, y and z'}`)
        }
        if (dtype === '2d') {
            arrSrc.push([r.x, r.y, r.z])
        }
        else { //dtype==='3d'
            arrSrc.push([r.x, r.y, r.z, r.v])
        }
    }
    // console.log('arrSrc', arrSrc)

    //arrTar, 內插點之x,y(3d另加z)須皆為有效數字, 否則整批reject(回傳須與內插點逐筆對位, 不略過)
    let arrTar = []
    for (let i = 0; i < ptsTar.length; i++) {
        let r = gv(ptsTar[i], keys, dtype === '3d' ? 3 : 2)
        if (r.x === null || r.y === null || (dtype === '3d' && r.z === null)) {
            return Promise.reject(`invalid psTar${isOne ? '' : `[${i}]`}: must be a point with valid ${dtype === '3d' ? 'x, y and z' : 'x and y'}`)
        }
        if (dtype === '2d') {
            arrTar.push([r.x, r.y])
        }
        else { //dtype==='3d'
            arrTar.push([r.x, r.y, r.z])
        }
    }
    // console.log('arrTar', arrTar)

    //variogram_model, 未列於MODELS者kriging.exe會全部回0而不報錯, 故同未給而用預設
    let variogram_model = rd.enum('variogram_model', 'exponential', MODELS)

    //nlags, 須為不小於1之整數(整數字串亦可, 轉為數值), 否則(0、負數、小數、Infinity、非數字)改用預設9
    let nlags = rd.int('nlags', 9, { min: 1 }, 'an integer of at least 1')

    //timeout, 執行kriging.exe之時限毫秒(有效值同wsemi execProcess), 未給為null即不限時; 給了而無效即拒絕(不改用不限時, 否則使用端以為有時限而實際沒有);
    //opt非一般物件者整份視為未給(同其他鍵), 故先以status判定, 不使strictNum因opt本身而拒絕
    let timeout = null
    if (rd.status('timeout') !== 'absent') {
        try {
            timeout = rd.strictNum('timeout', null, { gt: 0, use: 'timer' }, 'a number of milliseconds greater than 0 and at most 2147483647')
        }
        catch (err) {
            return Promise.reject(err.message)
        }
    }

    //prog, 經ensureBins取得kriging.exe(依bin/manifest.json校驗, 首次使用時自鏡像或GitHub取得, 之後自快取取得),
    //取不到時維持本函數既有之字串reject: ensureBins(wsemi fsEnsureBins)拒絕之錯誤物件附rejectText(「[錯誤碼] 訊息」, 離線缺檔時只列檔名與固定說明,
    //不帶路徑、網址與sha256, 輸入參數之檢測機制V20; 應放之位置在其err.missing[], 字串無此欄位, 由說明指引呼叫ensureBins()讀取)
    let prog = ''
    try {
        let bins = await ensureBins({ names: fnExe })
        prog = bins[fnExe]
    }
    catch (err) {
        let rt = get(err, 'rejectText')
        return Promise.reject(isestr(rt) ? rt : MSG_BINS_FAIL)
    }
    // console.log('prog', prog)

    //fpIn, fpOut, 暫存json檔寫作業系統暫存資料夾(wsemi genTmpFilePath之預設, 檔名為前綴+pid.8碼亂數.json), 不寫prog所在之快取資料夾(快取內容由清單校驗, 且可能為共用或唯讀)
    let fpIn = genTmpFilePath('json', { prefix: 'w-kriging_fpIn_' })
    let fpOut = genTmpFilePath('json', { prefix: 'w-kriging_fpOut_' })

    //rIn
    let rIn = {
        src: arrSrc,
        pred: arrTar,
    }

    //save, 寫入失敗以字串reject(同本函數其他reject之型態): 固定詞彙, 帶系統錯誤碼時為[code] 說明, 不帶路徑與原錯誤訊息(V20)
    try {
        chkFsResult(fsWriteText(fpIn, JSON.stringify(rIn)), MSG_WRITE)
    }
    catch (err) {
        let code = get(err, 'code')
        return Promise.reject(isestr(code) ? `[${code}] ${MSG_WRITE}` : MSG_WRITE)
    }

    //inp
    let inp = {
        fpIn,
        fpOut,
        opt: {
            variogram_model,
            nlags,
        },
    }
    // console.log('inp', inp)

    //input to b64
    let cInput = JSON.stringify(inp)
    let b64Input = str2b64(cInput)

    //execProcess, 逾時(opt.timeout)由execProcess終止整棵行程樹後才reject; 是否逾時與行程之pid取自onTrace, 不解析訊息文字
    let isTimeout = false
    let pid = null
    let t0 = Date.now()
    await execProcess(prog, b64Input, {
        timeout,
        onTrace: (ev) => {
            if (ev.type === 'spawn') {
                pid = ev.pid
            }
            if (ev.type === 'timeout') {
                isTimeout = true
            }
        },
    })
        .catch((err) => {
            if (isTimeout) {
                errTemp = MSG_TIMEOUT
                clearExtracted(pid, t0)
                return
            }
            console.log('execProcess catch', err)
            errTemp = err.toString()
        })

    //read output, 讀不到或無法解析時output維持null, 由下方check以字串reject;
    //kriging.exe(python json.dumps)把非有限數寫成NaN、Infinity, 非合法JSON而無法解析, 另以原文辨識(isNotFinite), 不當成一般之無法解析
    let output = null
    let isNotFinite = false
    let rj = fsReadJson(fpOut)
    if (!rj.error) {
        output = rj.success
        // console.log('output', output)
    }
    else {
        isNotFinite = /NaN|Infinity/.test(fsReadText(fpOut).success)
    }

    //unlinkSync
    try {
        fs.unlinkSync(fpIn)
    }
    catch (err) {}

    //unlinkSync
    try {
        fs.unlinkSync(fpOut)
    }
    catch (err) {}

    //check
    if (errTemp) {
        return Promise.reject(errTemp)
    }

    //check, 輸出含非有限數
    if (isNotFinite) {
        return Promise.reject(MSG_NOT_FINITE)
    }

    //check
    if (!isarr(output)) {
        return Promise.reject(`output[${cstr(output)}] is not an array`)
    }

    //check, 各內插點須皆有有限之估計值(null或筆數不足者同屬無法計算, 不以null當結果回傳)
    if (!arrTar.every((p, k) => Number.isFinite(output[k]))) {
        return Promise.reject(MSG_NOT_FINITE)
    }

    //rs
    let rs = []
    each(arrTar, (p, k) => {

        //v
        let v = output[k]

        //push
        if (dtype === '2d') {
            rs.push({
                [keyX]: p[0],
                [keyY]: p[1],
                [keyZ]: v,
            })
        }
        else { //dtype==='3d'
            rs.push({
                [keyX]: p[0],
                [keyY]: p[1],
                [keyZ]: p[2],
                [keyV]: v,
            })
        }

    })

    if (isOne) {
        rs = rs[0]
    }

    return rs
}


//ensureBins, 供部署前預先取得kriging.exe(WKriging.ensureBins), 見README〈外部執行檔〉
WKriging.ensureBins = ensureBins


export default WKriging
