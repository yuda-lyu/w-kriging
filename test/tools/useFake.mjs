import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { buildFakePkg, buildStubPkg } from './fakeKriging.mjs'


//isWin, 本機是否為Windows(載入時取得, 其後asWin之改寫不影響)
let isWin = process.platform === 'win32'


//itExe、describeExe, 需要起執行檔(真exe或替身exe, 皆僅Windows)之案: 非Windows者照常註冊並標示略過(pending), 使數量看得出來, 不得改為不註冊
//  it、describe須於呼叫當下才取用, 不得於載入時存成常數: mocha平行模式之同一工作者行程依序執行多檔, 每檔各有一組it、describe, 而本模組只載入一次,
//  存下者為第一檔所用, 其後各檔之案會登記至已結束之套件而不執行, 且無任何訊息(由unit-platform.test.mjs守門)
function itExe(...args) {
    return (isWin ? it : it.skip)(...args)
}
function describeExe(...args) {
    return (isWin ? describe : describe.skip)(...args)
}


//asWin, 同步執行fun, 其間process.platform視為win32: 供非Windows亦能驗「取得執行檔之前」之檢測(WKriging於被呼叫當下同步讀process.platform, 至呼叫ensureBins為止皆為同步)
function asWin(fun) {
    if (isWin) {
        return fun()
    }
    let d = Object.getOwnPropertyDescriptor(process, 'platform')
    Object.defineProperty(process, 'platform', { ...d, value: 'win32' })
    try {
        return fun()
    }
    finally {
        Object.defineProperty(process, 'platform', d)
    }
}


//rejectOf, 等候並取得reject值(未reject者回傳哨兵物件)
let NOT_REJECTED = { notRejected: true }
async function rejectOf(p) {
    try {
        await p
    }
    catch (err) {
        return err
    }
    return NOT_REJECTED
}


//useFake, 於describe內呼叫: 註冊before、after以建立與清除夾具test/_tmp/<tag>/(替身exe、模擬安裝夾、鏡像與快取; 非Windows者為ensureBins之替身), 並把系統暫存資料夾改為夾具內之tmp/
//  環境變數W_KRIGING_TEST_SRC可指向另一份src資料夾(舊版副本), 供修改前之紅燈驗證; 未給即用src
//  回傳{ fdRoot, fdTmp, fk(夾具, before之後才有值), kg(psSrc, psTar, opt)呼叫WKriging, kgAs(mode, psSrc, psTar, opt)使替身以該模式執行(環境變數於該次結束才移除, 不可與他次並行), call(…)回傳{ r, runs }, withNoExe(fun)使其間取不到執行檔, expectRejectNoRun(…)斷言以指定字串拒絕且未起執行檔 }
function useFake(tag) {
    let fdRoot = path.resolve(`./test/_tmp/${tag}${process.env.W_KRIGING_TEST_TAG || ''}`) //環境變數由unit-platform之子行程給
    let fdTmp = path.join(fdRoot, 'tmp')
    let ENV_KEYS = ['W_BIN_MIRROR', 'W_BIN_CACHE', 'W_BIN_OFFLINE', 'TEMP', 'TMP', 'TMPDIR']
    let envBk = {}
    let WKriging = null
    let u = { fdRoot, fdTmp, fk: null }

    before(function() {
        this.timeout(120000)
        fs.rmSync(fdRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
        fs.mkdirSync(fdTmp, { recursive: true })
        u.fk = (isWin ? buildFakePkg : buildStubPkg)(fdRoot, { srcDir: process.env.W_KRIGING_TEST_SRC || 'src' })
        for (let k of ENV_KEYS) {
            envBk[k] = process.env[k]
        }
        Object.assign(process.env, u.fk.env, { TEMP: fdTmp, TMP: fdTmp, TMPDIR: fdTmp }) //os.tmpdir()之落點改為夾具內, 供檢查交換檔清除與模擬寫入失敗
        return import(pathToFileURL(u.fk.fpModule).href).then((m) => {
            WKriging = m.default
        })
    })

    after(function() {
        for (let k of ENV_KEYS) {
            if (envBk[k] === undefined) {
                delete process.env[k]
            }
            else {
                process.env[k] = envBk[k]
            }
        }
        fs.rmSync(fdRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
        try {
            fs.rmdirSync(path.resolve('./test/_tmp')) //尚有其他測試之暫存時非空, 略過
        }
        catch (err) {}
    })

    u.kg = (...args) => asWin(() => WKriging(...args))

    u.kgAs = async (mode, ...args) => {
        process.env.FAKE_KRIGING_MODE = mode
        try {
            return await u.kg(...args)
        }
        finally {
            delete process.env.FAKE_KRIGING_MODE
        }
    }

    u.call = async (psSrc, psTar, opt) => {
        u.fk.reset()
        let r = await u.kg(psSrc, psTar, opt)
        return { r, runs: u.fk.runs() }
    }

    //withNoExe, 執行fun, 其間離線而快取與鏡像皆空: 凡走到取得執行檔者必以[E_OFFLINE_MISSING]拒絕(非Windows者為替身之[E_STUB]), 供驗「先於取得執行檔」;
    //  只看替身未被執行(expectRejectNoRun)不足以驗此事: 檢測移至取得之後、執行之前者照樣未執行
    u.withNoExe = async (fun) => {
        let fdNone = path.join(fdRoot, 'none')
        fs.mkdirSync(fdNone, { recursive: true })
        let bk = { W_BIN_MIRROR: process.env.W_BIN_MIRROR, W_BIN_CACHE: process.env.W_BIN_CACHE }
        process.env.W_BIN_MIRROR = path.join(fdNone, 'mirror')
        process.env.W_BIN_CACHE = path.join(fdNone, 'cache')
        try {
            //對照: 有效輸入於此環境確實走到取得執行檔而失敗
            let e = await rejectOf(u.kg([{ x: 0.1, y: 0.2, z: 1.5 }, { x: 1.1, y: 0.3, z: 2.5 }], [{ x: 0.5, y: 0.6 }]))
            assert.match(String(e), /^\[E_(OFFLINE_MISSING|STUB)\]/, 'valid input must reach ensureBins')
            return await fun()
        }
        finally {
            for (let k of Object.keys(bk)) {
                if (bk[k] === undefined) {
                    delete process.env[k]
                }
                else {
                    process.env[k] = bk[k]
                }
            }
        }
    }

    u.expectRejectNoRun = async (psSrc, psTar, opt, msg, label) => {
        u.fk.reset()
        let e = await rejectOf(u.kg(psSrc, psTar, opt))
        assert.strictEqual(e, msg, `${label}: reject value`)
        assert.strictEqual(u.fk.runs().length, 0, `${label}: kriging.exe must not be started`)
    }

    return u
}


export { isWin, itExe, describeExe, asWin, rejectOf, useFake }
