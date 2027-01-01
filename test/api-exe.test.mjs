import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import WKriging from '../src/WKriging.mjs'
import { setBinEnv } from './tools/binEnv.mjs'
import { describeExe, rejectOf } from './tools/useFake.mjs'
import waitUntil from './tools/waitUntil.mjs'


//真kriging.exe對無法計算之資料與時限之行為(README〈計算不出來時之結果〉之表): 需真exe(僅Windows), 以本機鏡像離線供檔; 每案起一次真exe
let PS = [{ x: -0.1, y: -0.1, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 1, z: 10 }, { x: 0, y: 1, z: 0 }]


describeExe('api-exe', function() {
    this.timeout(180000)

    let env = null
    let fdTmp = path.resolve('./test/_tmp/api-exe-tmp')
    let bk = { TEMP: process.env.TEMP, TMP: process.env.TMP }

    before(function() {
        env = setBinEnv('api-exe')
        fs.mkdirSync(fdTmp, { recursive: true })
        process.env.TEMP = fdTmp
        process.env.TMP = fdTmp
    })

    after(function() {
        Object.assign(process.env, bk)
        fs.rmSync(fdTmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
        env.restore()
    })

    it('observations that are all equal: resolves, every estimate is 0', async function() {
        let r = await WKriging(PS.map((p) => ({ ...p, z: 5 })), [{ x: 0.1, y: 0.95 }, { x: 0.5, y: 0.5 }])
        assert.deepEqual(r, [{ x: 0.1, y: 0.95, z: 0 }, { x: 0.5, y: 0.5, z: 0 }])
        assert.deepEqual(fs.readdirSync(fdTmp), [])
    })

    it('a target too far away for the linear model: the output holds NaN, so the whole call rejects with a fixed string', async function() {
        let e = await rejectOf(WKriging(PS, [{ x: 0.5, y: 0.5 }, { x: 1e200, y: 1e200 }], { variogram_model: 'linear' }))
        assert.equal(e, 'can not compute with the given points: kriging.exe returned a value that is not a finite number')
        assert.deepEqual(fs.readdirSync(fdTmp), [])
    })

    //watchTmp, 呼叫期間持續查看暫存夾, 回傳kriging.exe之解壓資料夾所出現過之位置(數字與亂數段去除)
    async function watchTmp(fn) {
        let seen = new Set()
        let ls = (fd) => {
            try {
                return fs.readdirSync(fd)
            }
            catch (err) {
                return [] //查看當下已被刪除
            }
        }
        let t = setInterval(() => {
            for (let v of ls(fdTmp)) {
                for (let s of [v, ...(/^wsemi-exec-/.test(v) ? ls(path.join(fdTmp, v)).map((k) => `${v}/${k}`) : [])]) {
                    if (/_MEI/.test(s)) {
                        seen.add(s.replace(/(_MEI|wsemi-exec-)\w+/g, '$1'))
                    }
                }
            }
        }, 10)
        try {
            await fn()
        }
        finally {
            clearInterval(t)
        }
        return [...seen]
    }

    it('the executable extracts itself into a folder of its own, which is gone after success and after repeated calls', async function() {
        for (let i = 0; i < 2; i++) {
            let seen = await watchTmp(async () => {
                let r = await WKriging(PS, [{ x: 0.1, y: 0.95 }], { variogram_model: 'gaussian' })
                assert.equal(r.length, 1)
            })
            assert.deepEqual(seen, ['wsemi-exec-/_MEI'])
            assert.deepEqual(fs.readdirSync(fdTmp), [])
        }
    })

    it('opt.timeout: rejects, the executable is no longer running and nothing is left in the temp folder', async function() {
        let ps = Array.from({ length: 1500 }, (_, i) => [Math.sin(i) * 100, Math.cos(i * 1.3) * 100, Math.sin(i * 0.7) * 10])
        for (let timeout of [1, 500, 1000]) {
            let e = await rejectOf(WKriging(ps, [[0.5, 0.5]], { timeout }))
            assert.equal(e, '[E_TIMEOUT] kriging.exe did not finish within opt.timeout')
            //輸出檔不計: 太晚才被結束者於拒絕之後才寫出之輸出檔會留下(R-INPUT-01已知限制⑨), 交換檔之清除由unit-output以替身驗
            let ls = () => fs.readdirSync(fdTmp).filter((v) => !/^w-kriging_fpOut_/.test(v))
            await waitUntil(() => ls().length === 0)
            assert.deepEqual(ls(), [], `${timeout}`)
        }
        //執行中之執行檔刪不掉, 刪得掉即表示已無行程使用之
        let fd = fs.readdirSync(env.fdCache).map((v) => path.join(env.fdCache, v, 'kriging.exe')).filter((v) => fs.existsSync(v))
        assert.equal(fd.length, 1)
        fs.unlinkSync(fd[0])
        assert.equal(fs.existsSync(fd[0]), false)
        assert.deepEqual(env.netCalls, [])
    })

})
