import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import { itExe, rejectOf, useFake } from './tools/useFake.mjs'


//執行檔之輸出與時限(R-INPUT-01規則8、9): 輸出含非有限數者以固定訊息拒絕; opt.timeout之檢測, 逾時之訊息、行程與暫存檔之清除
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
            assert.deepEqual(pids.map(isAlive), [false, false])

            //只留下: 他行程之_MEI12、本次起動前即存在者(_MEI<pid>3)、pid較長之他行程所用者(_MEI<pid>22); 本次之解壓資料夾與兩個交換檔皆已刪
            let left = ['_MEI12', `_MEI${pids[0]}22`, `_MEI${pids[0]}3`]
            assert.deepEqual(fs.readdirSync(fdTmp).sort(), left.slice().sort())
            for (let fn of left) {
                fs.rmSync(path.join(fdTmp, fn), { recursive: true, force: true })
            }
        })

        itExe('an executable that fails by itself before the time is up is not reported as a timeout', async function() {
            let logBk = console.log
            console.log = () => {}
            let e = null
            try {
                e = await rejectOf(kgAs('fake-exit', PS, PT, { timeout: 60000 }))
            }
            finally {
                console.log = logBk
            }
            assert.equal(typeof e, 'string')
            assert.match(e, /^code\[3\]:/)
            assert.deepEqual(fs.readdirSync(fdTmp), [])
        })

        itExe('any value above 0 is a time limit, even less than 1 millisecond', async function() {
            for (let timeout of [0.5, '1']) {
                assert.equal(await rejectOf(kg(PS, PT, { timeout })), MSG_TIMEOUT)
            }
            assert.deepEqual(fs.readdirSync(fdTmp), [])
        })

        itExe('the extracted folder is looked for where Windows puts it: in TMP when it differs from TEMP, in TEMP when TMP is not set', async function() {
            this.timeout(60000)
            let fdTmp2 = path.join(fdTmp, '..', 'tmp2')
            fs.mkdirSync(fdTmp2)
            try {
                for (let fd of [fdTmp2, fdTmp]) {
                    if (fd === fdTmp2) {
                        process.env.TMP = fdTmp2
                    }
                    else {
                        delete process.env.TMP
                    }
                    fake.fk.reset()
                    assert.equal(await rejectOf(kgAs('fake-hang', PS, PT, { timeout: 3000 })), MSG_TIMEOUT)
                    let pids = fake.fk.hangPids()
                    assert.ok(pids !== null, 'the stand-in must have reached the hanging point')
                    let left = [`_MEI${pids[0]}22`, `_MEI${pids[0]}3`]
                    assert.deepEqual(fs.readdirSync(fd).sort(), left)
                    for (let fn of left) {
                        fs.rmSync(path.join(fd, fn), { recursive: true, force: true })
                    }
                }
                assert.deepEqual(fs.readdirSync(fdTmp), [])
            }
            finally {
                process.env.TMP = fdTmp
                fs.rmSync(fdTmp2, { recursive: true, force: true })
            }
        })

        itExe('an extracted folder that stays in use for a moment after the end is removed as well', async function() {
            this.timeout(60000)
            fake.fk.reset()
            let st = { isDone: false }
            let p = rejectOf(kgAs('fake-hang', PS, PT, { timeout: 3000 })).then((e) => {
                st.isDone = true
                return e
            })
            //等替身寫出兩個pid(寫到一半者不足兩個)
            let pids = []
            while (!(pids[1] > 0) && !st.isDone) {
                await new Promise((resolve) => setTimeout(resolve, 20))
                pids = fake.fk.hangPids() || []
            }
            let pid = pids[0]
            assert.ok(pid > 0, 'the stand-in must have reached the hanging point')

            //holder, 以該資料夾為工作目錄之行程(其間刪不掉該資料夾): 待替身結束後再停留0.9秒才結束
            let js = `let f = () => { try { process.kill(${pid}, 0) } catch (e) { setTimeout(() => {}, 900); return } setTimeout(f, 20) }; console.log('ready'); f()`
            let holder = spawn(process.execPath, ['-e', js], { cwd: path.join(fdTmp, `_MEI${pid}2`), windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
            let ended = new Promise((resolve) => holder.on('close', resolve))
            await new Promise((resolve) => holder.stdout.once('data', resolve))
            assert.equal(st.isDone, false, 'the folder must be in use before the time is up')

            assert.equal(await p, MSG_TIMEOUT)
            let left = [`_MEI${pid}22`, `_MEI${pid}3`]
            assert.deepEqual(fs.readdirSync(fdTmp).sort(), left)
            await ended
            for (let fn of left) {
                fs.rmSync(path.join(fdTmp, fn), { recursive: true, force: true })
            }
        })

        itExe('a run that finishes in time leaves the extracted folders of others alone', async function() {
            let fdOther = path.join(fdTmp, '_MEI12')
            fs.mkdirSync(fdOther)
            try {
                let { r } = await call(PS, PT, { timeout: 60000 })
                assert.equal(r.length, 2)
                assert.deepEqual(fs.readdirSync(fdTmp), ['_MEI12'])
            }
            finally {
                fs.rmSync(fdOther, { recursive: true, force: true })
            }
        })

    })

})
