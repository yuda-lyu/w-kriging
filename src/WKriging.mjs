import path from 'path'
import os from 'os'
import fs from 'fs'
import process from 'process'
import get from 'lodash-es/get.js'
import each from 'lodash-es/each.js'
import genID from 'wsemi/src/genID.mjs'
import str2b64 from 'wsemi/src/str2b64.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isearr from 'wsemi/src/isearr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import cstr from 'wsemi/src/cstr.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import fsWriteText from 'wsemi/src/fsWriteText.mjs'
import fsReadJson from 'wsemi/src/fsReadJson.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import execProcess from 'wsemi/src/execProcess.mjs'
import ensureBins from './ensureBins.mjs'


//fnExe, kriging執行檔名稱
let fnExe = 'kriging.exe'


//MSG_WRITE, 暫存輸入檔寫入失敗之固定訊息(不含路徑與原錯誤訊息)
let MSG_WRITE = 'failed to write the input file'


function isWindows() {
    return process.platform === 'win32'
}


//rejectOfBins, 取不到kriging.exe時之字串reject內容: `[錯誤碼] 說明`
//離線缺檔(E_OFFLINE_MISSING)只寫缺哪個檔(名稱)與固定之準備說明, 不帶路徑、網址與sha256(輸入參數之檢測機制V20);
//應放之位置(cachePath、mirrorPath)與sha256、大小等在ensureBins()所拒絕之錯誤物件的err.missing[](結構欄位), 字串無此欄位故以固定說明指引呼叫ensureBins()讀取
function rejectOfBins(err) {
    let code = get(err, 'code', '')
    if (code === 'E_OFFLINE_MISSING') {
        let names = []
        let missing = get(err, 'missing', [])
        if (isearr(missing)) {
            each(missing, (m) => {
                let n = get(m, 'name', '')
                if (isestr(n)) {
                    names.push(n)
                }
            })
        }
        if (names.length === 0) {
            names.push(fnExe)
        }
        return `[${code}] ${names.join(', ')}: missing from the cache and the mirror while offline; for offline preparation call ensureBins() and read err.missing[] (cachePath, mirrorPath) to get where to put it`
    }
    let msg = get(err, 'message', cstr(err))
    return isestr(code) ? `[${code}] ${msg}` : msg
}


//gn, 取點之一個數值欄位: 先取鍵名欄位, 無效再取索引位置(陣列點), 皆無效回null;
//檢測之值即使用之值: 以isenum判定(有限數或十進位數字字串; 不收Infinity、NaN、'Infinity'、'0x10'、'0b11'、標記字串、布林), 其後一律用Number取值(輸入參數之檢測機制K4)
function gn(p, key, ind) {
    let a = get(p, key)
    if (isenum(a)) {
        return Number(a)
    }
    let b = get(p, ind)
    if (isenum(b)) {
        return Number(b)
    }
    return null
}


//gv, 取點之x,y,z,v(無效或讀取拋錯者為null): n為需要之欄位數(2為x,y; 3加z; 4加v), 未需要者不讀取
function gv(p, keys, n) {
    try {
        let x = gn(p, keys[0], 0)
        let y = gn(p, keys[1], 1)
        let z = n >= 3 ? gn(p, keys[2], 2) : null
        let v = n >= 4 ? gn(p, keys[3], 3) : null
        return { x, y, z, v }
    }
    catch (err) {
        return { x: null, y: null, z: null, v: null }
    }
}


/**
 * Kriging內外插值，支援2D與3D
 *
 * @param {Array} psSrc 輸入二維座標加觀測數據點陣列，為[{x:x1,y:y1,z:z1},{x:x2,y:y2,z:z2},...]點物件之陣列，或可為[[x1,y1,z1],[x2,y2,z2],...]點陣列之陣列，亦可支援三維座標加觀測數據點陣列，為[{x:x1,y:y1,z:z1,v:v1},{x:x2,y:y2,z:z2,v:v2},...]點物件之陣列，或可為[[x1,y1,z1,v1],[x2,y2,z2,v2],...]點陣列之陣列。點之各欄位(x、y、z、v)須為有效數字：有限之數字或十進位數字字串(可帶頭尾空白、正負號、小數點、科學記號，如' 12 '、'-.5'、'1e3')，轉為數值後才交給kriging.exe；Infinity、-Infinity、NaN、'Infinity'、'0x10'(十六進位、二進位與八進位寫法)、標記字串('-'、'NP'、'')、null、布林、物件、BigInt皆為無效。維度判定：任一數據點有有效之v即為三維，三維時每個數據點皆須有x、y、z、v，缺v者不會被靜默當成二維；全部數據點皆無有效之v為二維，每個數據點須有x、y、z。任一數據點之必要欄位無效，整批reject
 * @param {Array|Object} psTar 輸入二維座標點陣列或點物件，為[{x:x1,y:y1},{x:x2,y:y2},...]點物件之陣列，或{x:x1,y:y1}點物件，亦可支援三維座標點陣列或點物件，為[{x:x1,y:y1,z:z1},{x:x2,y:y2,z:z2},...]點物件之陣列，或{x:x1,y:y1,z:z1}點物件。欄位須為有效數字(定義同psSrc)，二維需x、y，三維(依psSrc判定)需x、y、z，任一內插點之必要欄位無效，整批reject(回傳須與內插點逐筆對位，不略過)
 * @param {Object} [opt={}] 輸入設定物件，須為一般物件，非一般物件(陣列、函數、類別實例等)視為未給而全部採預設，各鍵之值非預期亦視為未給而採預設(不報錯)，預設{}
 * @param {Boolean} [opt.debug=false] 輸入是否於opt之鍵非預期而改用預設時輸出警告(警告只含鍵名與預設，不含值)布林值，須恰為true才生效，預設false
 * @param {Function} [opt.funLog=null] 輸入警告輸出函數，格式為(msg, { fn, reason, key })=>{}，僅opt.debug為true時有用，未給則用console.warn，預設null
 * @param {String} [opt.keyX='x'] 輸入點物件之x欄位字串，為座標，預設'x'
 * @param {String} [opt.keyY='y'] 輸入點物件之y欄位字串，為座標，預設'y'
 * @param {String} [opt.keyZ='z'] 輸入點物件之z欄位字串，若為二維則為觀測值，若為三維則為座標，預設'z'
 * @param {String} [opt.keyV='v'] 輸入點物件之v欄位字串，為觀測值，預設'v'
 * @param {String} [opt.variogram_model='exponential'] 輸入變異圖模式字串，可選'linear'、'power'、'gaussian'、'spherical'、'exponential'、'hole-effect'，其定義詳見pykrige，預設'exponential'
 * @param {Integer} [opt.nlags=9] 輸入變異圖統計直條圖數量整數，其定義詳見pykrige，須為不小於1之整數(整數字串如'5'亦可，轉為數值)，0、負數、小數(如2.7)、Infinity、非數字等視為未給，預設9
 * @returns {Promise} 回傳Promise，resolve回傳成功訊息，reject回傳錯誤訊息(一律為字串；psSrc、psTar之點無效時為固定詞彙`invalid psSrc[索引]: must be a point with valid x, y and z`(三維為`x, y, z and v`)與`invalid psTar[索引]: must be a point with valid x and y`(三維為`x, y and z`；psTar為單一點物件時不帶索引)，不含輸入值，先於取得kriging.exe與寫檔，不起kriging.exe；暫存之輸入檔寫入失敗時為固定詞彙`failed to write the input file`(帶系統錯誤碼時為`[錯誤碼] failed to write the input file`)，不帶路徑；取不到kriging.exe時為`[錯誤碼] 說明`，離線缺檔(E_OFFLINE_MISSING)之說明只含檔名與固定之準備說明，不帶路徑與sha256，應放之位置請呼叫WKriging.ensureBins()讀其錯誤之err.missing[]之cachePath與mirrorPath)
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

    //check psSrc
    if (!isearr(psSrc)) {
        return Promise.reject('psSrc is not an array')
    }

    //check psTar
    if (!iseobj(psTar) && !isearr(psTar)) {
        return Promise.reject('psTar is not an object or array')
    }

    //isOne
    let isOne = iseobj(psTar)
    if (isOne) {
        psTar = [psTar]
    }

    //rd, 讀opt之函數(opt須為一般物件, 非一般物件或鍵之值非預期者視為未給而改用預設; opt.debug為true時輸出警告, 輸入參數之檢測機制K3、V4)
    let rd = getOptReader('w-kriging WKriging', opt)

    //keyX
    let keyX = rd('keyX', 'x', isestr, 'a non-empty string', '\'x\'')

    //keyY
    let keyY = rd('keyY', 'y', isestr, 'a non-empty string', '\'y\'')

    //keyZ
    let keyZ = rd('keyZ', 'z', isestr, 'a non-empty string', '\'z\'')

    //keyV
    let keyV = rd('keyV', 'v', isestr, 'a non-empty string', '\'v\'')

    //keys
    let keys = [keyX, keyY, keyZ, keyV]

    //rsSrc, 逐點取x,y,z,v(無效者為null)
    let rsSrc = []
    each(psSrc, (p) => {
        rsSrc.push(gv(p, keys, 4))
    })

    //dtype, 任一數據點有有效之v即為3d(3d時各點須皆有v, 缺v者於下方被拒, 不再只看首點而把整批靜默當2d), 全部數據點皆無有效之v為2d
    let dtype = '2d'
    each(rsSrc, (r) => {
        if (r.v !== null) {
            dtype = '3d'
        }
    })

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
    for (let i = 0; i < psTar.length; i++) {
        let r = gv(psTar[i], keys, dtype === '3d' ? 3 : 2)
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

    //variogram_model
    let variogram_model = rd('variogram_model', 'exponential', isestr, 'a non-empty string', '\'exponential\'')

    //nlags, 須為不小於1之整數(整數字串亦可, 轉為數值), 否則(0、負數、小數、Infinity、非數字)改用預設9
    let nlags = rd.int('nlags', 9, { min: 1 }, 'an integer of at least 1')

    //prog, 經ensureBins取得kriging.exe(依bin/manifest.json校驗, 首次使用時自鏡像或GitHub取得, 之後自快取取得),
    //取不到時維持本函數既有之字串reject, 內容為[code] message(離線缺檔時為檔名與固定說明, 不帶路徑與sha256, 見rejectOfBins)
    let prog = ''
    try {
        let bins = await ensureBins({ names: fnExe })
        prog = bins[fnExe]
    }
    catch (err) {
        return Promise.reject(rejectOfBins(err))
    }
    // console.log('prog', prog)

    //fdTmp, 暫存json檔寫作業系統暫存資料夾, 不寫prog所在之快取資料夾(快取內容由清單校驗, 且可能為共用或唯讀)
    let fdTmp = os.tmpdir()
    // console.log('fdTmp', fdTmp)

    //id
    let id = genID()

    //fpIn
    let fpIn = path.join(fdTmp, `_${id}_fpIn.json`)

    //fpOut
    let fpOut = path.join(fdTmp, `_${id}_fpOut.json`)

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

    //execProcess
    await execProcess(prog, b64Input)
        .catch((err) => {
            console.log('execProcess catch', err)
            errTemp = err.toString()
        })

    //read output, 讀不到或無法解析時output維持null, 由下方check以字串reject
    let output = null
    let rj = fsReadJson(fpOut)
    if (!rj.error) {
        output = rj.success
        // console.log('output', output)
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

    //check
    if (!isarr(output)) {
        return Promise.reject(`output[${cstr(output)}] is not an array`)
    }

    //rs
    let rs = []
    each(arrTar, (p, k) => {

        //v
        let v = get(output, k, null)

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
