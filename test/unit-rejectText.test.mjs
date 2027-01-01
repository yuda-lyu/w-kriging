import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { asWin } from './tools/useFake.mjs'


//取不到kriging.exe時WKriging之字串reject: 轉交ensureBins()拒絕值之rejectText(wsemi fsEnsureBins附於錯誤物件); 未附者回固定詞彙, 不回顯拒絕值之內容(診斷輸出與遮罩、V20)
//以替身ensureBins.mjs(test/_tmp內之模擬src, 與WKriging.mjs並列)控制拒絕值, 不需真kriging.exe、不連網; 真wsemi之錯誤走api-ensureBins.test.mjs
//替身使本檔不需執行檔, 故非Windows亦執行(asWin)
//環境變數W_KRIGING_TEST_SRC可指向另一份src資料夾(舊版副本), 供修改前之紅燈驗證; 未給即用src


let MSG_FIXED = '[E_UNKNOWN] operation failed'
let STUB = 'export default async () => { throw globalThis.wkRejectStub }\n'


describe('unit-rejectText', function() {

    let fdRoot = path.resolve(`./test/_tmp/unit-rejectText${process.env.W_KRIGING_TEST_TAG || ''}`) //環境變數由unit-platform之子行程給
    let WKriging = null
    let P = [{ x: 0.1, y: 0.2, z: 1.5 }, { x: 1.1, y: 0.3, z: 2.5 }]
    let T = [{ x: 0.5, y: 0.6 }]

    //rejectWith, 使替身ensureBins以v拒絕, 回傳WKriging之reject值
    let rejectWith = async (v) => {
        globalThis.wkRejectStub = v
        try {
            await asWin(() => WKriging(P, T))
        }
        catch (err) {
            return err
        }
        return { notRejected: true }
    }

    before(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
        fs.mkdirSync(path.join(fdRoot, 'src'), { recursive: true })
        let fdSrc = process.env.W_KRIGING_TEST_SRC || 'src'
        for (let fn of fs.readdirSync(fdSrc).filter((v) => v.endsWith('.mjs') && v !== 'ensureBins.mjs')) {
            fs.copyFileSync(path.join(fdSrc, fn), path.join(fdRoot, 'src', fn))
        }
        fs.writeFileSync(path.join(fdRoot, 'src', 'ensureBins.mjs'), STUB, 'utf8')
        return import(pathToFileURL(path.join(fdRoot, 'src', 'WKriging.mjs')).href).then((m) => {
            WKriging = m.default
        })
    })

    after(function() {
        delete globalThis.wkRejectStub
        fs.rmSync(fdRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
        try {
            fs.rmdirSync(path.resolve('./test/_tmp')) //尚有其他測試之暫存時非空, 略過
        }
        catch (err) {}
    })

    it('rejectText of the rejected error is rejected as it is, its message and code are not used', async function() {
        let e = new Error('native message secret-4b1c')
        e.code = 'E_HTTP'
        e.rejectText = '[E_HTTP] text prepared by ensureBins'
        assert.strictEqual(await rejectWith(e), '[E_HTTP] text prepared by ensureBins')
    })

    //無rejectText或其值非非空字串者: 固定詞彙, 訊息、代碼、拋出值皆不回顯
    let noText = () => {
        let coded = new Error('native message secret-4b1c')
        coded.code = 'EPERM'
        let empty = new Error('secret-1')
        empty.rejectText = ''
        let notStr = new Error('secret-2')
        notStr.rejectText = { toString: () => 'secret-3' }
        return [
            ['an error with a code', coded],
            ['an error without a code', new Error('native message secret-4b1c')],
            ['an empty rejectText', empty],
            ['a rejectText that is not a string', notStr],
            ['a thrown string', 'raw secret-value'],
            ['a thrown undefined', undefined],
            ['a thrown null', null],
        ]
    }
    for (let [label, v] of noText()) {
        it(`${label}: rejects the fixed string without echoing the thrown value`, async function() {
            assert.strictEqual(await rejectWith(v), MSG_FIXED)
        })
    }

})
