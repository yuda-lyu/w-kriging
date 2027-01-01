import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { itExe, rejectOf, useFake } from './tools/useFake.mjs'
import waitUntil from './tools/waitUntil.mjs'


//執行檔之輸出與時限(R-INPUT-01規則6、8、9): 輸出含非有限數者以固定訊息拒絕; opt.timeout之檢測, 逾時之訊息、行程與暫存檔之清除; 執行檔之輸出放進拒絕訊息前之整理
//以替身exe之各模式(kgAs, 見test/tools/fakeKriging.mjs)重現; 真exe之對應案見api-exe.test.mjs
let PS = [{ x: 0.1, y: 0.2, z: 1.5 }, { x: 1.1, y: 0.3, z: 2.5 }, { x: 1.2, y: 1.4, z: 3.5 }]
let PT = [{ x: 0.5, y: 0.6 }, { x: 0.7, y: 0.8 }]
let MSG_NOT_FINITE = 'can not compute with the given points: kriging.exe returned a value that is not a finite number'
let MSG_TIMEOUT = '[E_TIMEOUT] kriging.exe did not finish within opt.timeout'
let MSG_BAD_TIMEOUT = 'invalid opt.timeout: must be a number of milliseconds greater than 0 and at most 2147483647'


//isAlive, 行程是否仍在
let isAlive = (pid) => {
    try {
        process.kill(pid, 0)
        return true
    }
    catch (err) {
        return false
    }
}


describe('unit-output', function() {

    let fake = useFake('unit-output')
    let { fdTmp, kg, kgAs, call, withNoExe } = fake

    describe('a value that is not a finite number in the output', function() {

        for (let [mode, what] of [['fake-nan', 'NaN'], ['fake-inf', 'Infinity'], ['fake-neginf', '-Infinity'], ['fake-null', 'null'], ['fake-short', 'fewer values than targets']]) {
            itExe(`${what}: rejects with the fixed string that these points can not be computed, and leaves no temp file`, async function() {
                fake.fk.reset()
                let e = await rejectOf(kgAs(mode, PS, PT))
                assert.equal(e, MSG_NOT_FINITE)
                assert.equal(fake.fk.runs().length, 1)
                assert.deepEqual(fs.readdirSync(fdTmp), [])
            })
        }

        itExe('finite values, among them 0, are returned', async function() {
            let { r } = await call(PS, [{ x: -1000, y: 0 }, { x: 0.7, y: 0.8 }])
            assert.deepEqual(r, [{ x: -1000, y: 0, z: 0 }, { x: 0.7, y: 0.8, z: 2000 + 0.7 + 0.8 }])
        })

    })

    describe('opt.timeout', function() {

        it('an unusable value is rejected before kriging.exe is obtained, not replaced by no limit', async function() {
            await withNoExe(async () => {
                for (let bad of [0, -1, NaN, Infinity, 2147483648, '10s', '', '0x10', true, {}, [], [5], 10n]) {
                    assert.equal(await rejectOf(kg(PS, PT, { timeout: bad })), MSG_BAD_TIMEOUT, `timeout ${typeof bad}`)
                }
                let o = {
                    get timeout() {
                        throw new Error('boom')
                    },
                }
                assert.equal(await rejectOf(kg(PS, PT, o)), MSG_BAD_TIMEOUT, 'throwing getter')
            })
        })

        itExe('undefined, null and an opt that is not a plain object mean not given; numbers and numeric strings in range are accepted', async function() {
            for (let opt of [{ timeout: undefined }, { timeout: null }, Object.assign([], { timeout: 1 }), { timeout: 60000 }, { timeout: ' 6e4 ' }, { timeout: 60000.5 }, { timeout: 2147483647 }]) {
                let { r } = await call(PS, PT, opt)
                assert.equal(r.length, 2)
            }
        })

        itExe('when the time is up: rejects with the fixed string, the processes have ended, and the files of this run are removed', async function() {
            this.timeout(60000)
            fake.fk.reset()
            //他行程之解壓資料夾, 不得刪除
            let fdOther = path.join(fdTmp, '_MEI12')
            fs.mkdirSync(fdOther)
            let logBk = console.log
            let logs = []
            console.log = (...args) => logs.push(args)
            let e = null
            try {
                e = await rejectOf(kgAs('fake-hang', PS, PT, { timeout: 3000 }))
            }
            finally {
                console.log = logBk
            }
            assert.equal(e, MSG_TIMEOUT)
            assert.deepEqual(logs, [])

            //替身已執行至懸置(否則下列各項無從驗起)
            let pids = fake.fk.hangPids()
            assert.ok(pids !== null, 'the stand-in must have reached the hanging point')
            assert.ok(await waitUntil(() => !pids.some(isAlive)), 'both processes must end')

            //只留下他行程之_MEI12; 本次之解壓資料夾(連同其專用之暫存資料夾)與兩個交換檔皆已刪
            await waitUntil(() => fs.readdirSync(fdTmp).length === 1)
            assert.deepEqual(fs.readdirSync(fdTmp), ['_MEI12'])
            fs.rmdirSync(fdOther)
        })

        itExe('an executable that fails by itself before the time is up is not reported as a timeout', async function() {
            let e = await rejectOf(kgAs('fake-exit', PS, PT, { timeout: 60000 }))
            assert.equal(e, 'code[3]: fake-exit')
            assert.deepEqual(fs.readdirSync(fdTmp), [])
        })

        itExe('any value above 0 is a time limit, even less than 1 millisecond', async function() {
            for (let timeout of [0.5, '1']) {
                assert.equal(await rejectOf(kg(PS, PT, { timeout })), MSG_TIMEOUT)
            }
            await waitUntil(() => fs.readdirSync(fdTmp).length === 0)
            assert.deepEqual(fs.readdirSync(fdTmp), [])
        })

        itExe('the executable extracts into a folder of its own, whether TMP differs from TEMP or is not set, and both temp folders end up empty', async function() {
            this.timeout(60000)
            let fdTmp2 = path.join(fdTmp, '..', 'tmp2')
            fs.mkdirSync(fdTmp2)
            try {
                for (let tmp of [fdTmp2, undefined]) {
                    if (tmp === undefined) {
                        delete process.env.TMP
                    }
                    else {
                        process.env.TMP = tmp
                    }
                    fake.fk.reset()
                    let p = rejectOf(kgAs('fake-hang', PS, PT, { timeout: 3000 }))
                    //等替身寫出兩個pid(寫到一半者不足兩個), 此時已建解壓資料夾
                    let st = { isDone: false }
                    p.then(() => {
                        st.isDone = true
                    })
                    let pids = []
                    while (!(pids[1] > 0) && !st.isDone) {
                        await new Promise((resolve) => setTimeout(resolve, 20))
                        pids = fake.fk.hangPids() || []
                    }
                    assert.ok(pids[1] > 0, 'the stand-in must have reached the hanging point')
                    //執行中: 解壓資料夾位於系統暫存資料夾內之專用夾, 不直接位於系統暫存資料夾
                    let fds = fs.readdirSync(fdTmp).filter((v) => fs.statSync(path.join(fdTmp, v)).isDirectory())
                    assert.equal(fds.length, 1)
                    assert.match(fds[0], /^wsemi-exec-/)
                    assert.deepEqual(fs.readdirSync(path.join(fdTmp, fds[0])), [`_MEI${pids[0]}2`])
                    assert.equal(await p, MSG_TIMEOUT)
                    await waitUntil(() => fs.readdirSync(fdTmp).length === 0)
                    assert.deepEqual([fs.readdirSync(fdTmp), fs.readdirSync(fdTmp2)], [[], []])
                }
            }
            finally {
                process.env.TMP = fdTmp
                fs.rmSync(fdTmp2, { recursive: true, force: true })
            }
        })

        itExe('an extracted folder that stays in use for a moment after the end is removed as well', async function() {
            this.timeout(60000)
            fake.fk.reset()
            //仍被占用: 專用之暫存資料夾之前3次刪除皆得EBUSY(不以行程實際占住: 其放開之時刻隨整機負載而變, 逾重試之總時限約2秒即刪不掉)
            let rmBk = fs.rmSync
            let n = 0
            fs.rmSync = function(fp, ...rest) {
                if (path.dirname(String(fp)) === fdTmp && /^wsemi-exec-/.test(path.basename(String(fp)))) {
                    n++
                    if (n <= 3) {
                        throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' })
                    }
                }
                return rmBk.call(this, fp, ...rest)
            }
            try {
                assert.equal(await rejectOf(kgAs('fake-hang', PS, PT, { timeout: 3000 })), MSG_TIMEOUT)
                assert.ok(fake.fk.hangPids() !== null, 'the stand-in must have reached the hanging point')
                await waitUntil(() => fs.readdirSync(fdTmp).length === 0)
            }
            finally {
                fs.rmSync = rmBk
            }
            assert.deepEqual(fs.readdirSync(fdTmp), [])
            assert.equal(n, 4)
        })

        itExe('what the executable leaves in its temp folder is removed after a normal end as well, the folders of others are left alone', async function() {
            let fdOther = path.join(fdTmp, '_MEI12')
            fs.mkdirSync(fdOther)
            try {
                let r = await kgAs('fake-tmp', PS, PT)
                assert.equal(r.length, 2)
                assert.deepEqual(fs.readdirSync(fdTmp), ['_MEI12'])
            }
            finally {
                fs.rmSync(fdOther, { recursive: true, force: true })
            }
        })

    })

    //執行檔之輸出為外來值: 不印至主控台, 放進拒絕訊息者為單行、遮憑證、至多200個字元另加..., 開頭之離開碼與原因保留(規則6)
    describe('the output of the executable in the reject message', function() {

        //quiet, 執行fun並斷言其間主控台無任何輸出(log、warn、error)
        let quiet = async (fun) => {
            let keys = ['log', 'warn', 'error']
            let bk = keys.map((k) => console[k])
            let n = 0
            for (let k of keys) {
                console[k] = () => {
                    n++
                }
            }
            try {
                return { r: await fun(), n }
            }
            finally {
                keys.forEach((k, i) => {
                    console[k] = bk[i]
                })
            }
        }

        itExe('a failure with a non-zero exit code: one line, the cause is kept, credentials are masked, the length is limited, nothing is printed', async function() {
            let { r: e, n } = await quiet(() => rejectOf(kgAs('fake-exit-dirty', PS, PT)))
            assert.equal(n, 0)
            assert.match(e, /^code\[3\]: fake-exit \? line1 line2 http:\/\//)
            assert.ok(!e.includes('pw-9f3a') && !e.includes('pw-7c1d'), 'credentials must be masked')
            assert.match(e, /C:\\data\\in\.json k+\.\.\.$/)
            assert.equal(Array.from(e).length, 203)
            assert.doesNotMatch(e, /\p{C}/u)
            assert.deepEqual(fs.readdirSync(fdTmp), [])
        })

        itExe('an output file that holds a string instead of an array: handled the same way', async function() {
            let { r: e, n } = await quiet(() => rejectOf(kgAs('fake-str', PS, PT)))
            assert.equal(n, 0)
            assert.match(e, /^output\[line1 line2 password=\S+ k+\.\.\.\] is not an array$/)
            assert.ok(!e.includes('pw-7c1d'), 'credentials must be masked')
            assert.equal(Array.from(e).length, 'output['.length + 203 + '] is not an array'.length)
        })

        itExe('an executable that can not be started: the code is in the message, nothing is printed', async function() {
            //另備一份src, 其ensureBins換成給出非執行檔(內容為文字)之替身: 真ensureBins校驗過之檔必為執行檔
            let fdSrc = path.join(fake.fdRoot, 'noexe', 'src')
            let fp = path.join(fake.fdRoot, 'noexe', 'kriging.exe')
            fs.cpSync(path.dirname(fake.fk.fpModule), fdSrc, { recursive: true })
            fs.writeFileSync(fp, 'text')
            fs.writeFileSync(path.join(fdSrc, 'ensureBins.mjs'), `export default async () => (${JSON.stringify({ 'kriging.exe': fp })})\n`, 'utf8')
            let { default: run } = await import(pathToFileURL(path.join(fdSrc, 'WKriging.mjs')).href)
            let { r: e, n } = await quiet(() => rejectOf(run(PS, PT)))
            assert.equal(n, 0)
            assert.match(e, /^spawn\[[A-Z]+\]: \S/)
            assert.ok(!e.includes('noexe'), 'the message must not show where the executable is')
            assert.deepEqual(fs.readdirSync(fdTmp), [])
        })

    })

})
