import assert from 'assert'
import fs from 'fs'
import path from 'path'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import { itExe, rejectOf, useFake } from './tools/useFake.mjs'


//輸入檢測與暫存檔讀寫之單元測試(不需真kriging.exe): 以替身exe(test/tools/fakeKriging.mjs)走完整之WKriging流程(ensureBins校驗取得、起行程、寫讀json交換檔),
//由替身記錄「交給exe之輸入」(src、pred、opt), 驗: 座標與觀測值之檢測與轉值(dspec〈輸入參數之檢測機制〉K4)、維度判定、opt之讀取(K3、V4)、nlags、輸入檔寫入失敗與輸出檔讀取之通道與訊息(V19、V20)
//非Windows: 只驗拒絕(取得執行檔之前)之案照常執行, 需替身exe之案(itExe)標示略過
//環境變數W_KRIGING_TEST_SRC可指向另一份src資料夾(舊版副本), 供修改前之紅燈驗證; 未給即用src
//輸入空間表(軸): 欄位(數據點x、y、z、v; 內插點x、y、z)×無效值種類(Infinity、-Infinity、NaN、'Infinity'、十六進位/二進位/八進位字串、'1e400'、'1e-400'下溢、標記字串、空字串、null、缺欄、布林、物件、陣列、包裝物件、BigInt)×點位置(首、中、末)
//  ×維度(2d、3d、各點不一致)×點之形式(物件、陣列、自訂鍵名)×psTar(陣列、單一物件)×nlags值×opt形態(一般物件、非一般物件、鍵之值非預期、讀取拋錯、debug)×失敗點(取得執行檔、寫輸入檔、exe無輸出、輸出無法解析、輸出非陣列)


//點之夾具: 各欄位之值逐筆相異(看值即知來自哪一點哪一欄)
function P2(last) {
    return [
        { x: 0.1, y: 0.2, z: 1.5 },
        { x: 1.1, y: 0.3, z: 2.5 },
        { x: 1.2, y: 1.4, z: 3.5 },
        last || { x: 0.3, y: 1.5, z: 4.5 },
    ]
}
function P3(first) {
    return [
        first || { x: 0.1, y: 0.2, z: 0.3, v: 11 },
        { x: 1.1, y: 0.4, z: 0.5, v: 12 },
        { x: 1.2, y: 1.3, z: 0.6, v: 13 },
        { x: 0.7, y: 1.4, z: 1.5, v: 14 },
        { x: 0.8, y: 0.9, z: 1.6, v: 15 },
    ]
}
let T2 = [{ x: 0.5, y: 0.6 }, { x: 0.7, y: 0.8 }]
let T3 = [{ x: 0.5, y: 0.6, z: 0.7 }, { x: 0.8, y: 0.9, z: 0.95 }]


//無效值之種類(標籤不含值)
let BAD = [
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['NaN', NaN],
    ['string Infinity', 'Infinity'],
    ['string hex', '0x10'],
    ['string binary', '0b11'],
    ['string octal', '0o7'],
    ['string overflow', '1e400'],
    ['string underflow', '1e-400'],
    ['marker string', '-'],
    ['empty string', ''],
    ['null', null],
    ['undefined', undefined],
    ['boolean', true],
    ['object', {}],
    ['array', []],
    ['wrapped number', Object(5)],
    ['BigInt', 10n],
]


//withBoom, 於物件加一個讀取即拋錯之可列舉欄位(存取器)
let boom = () => {
    throw new Error('boom')
}
function withBoom(o, key) {
    Object.defineProperty(o, key, { enumerable: true, get: boom })
    return o
}


//交換檔之檔名: 前綴w-kriging_fpIn_或w-kriging_fpOut_ + pid.8碼英數亂數.json(wsemi genTmpFilePath之格式);
//殘檔之篩選式, 由'the temporary json files are removed'案以實際交給exe之fpIn、fpOut檔名驗其能匹配(否則清除之斷言空轉)
let RE_TMP = /^w-kriging_fp(In|Out)_\d+\.[A-Za-z0-9]{8}\.json$/


describe('unit-input', function() {

    let fake = useFake('unit-input')
    let { fdRoot, kg, call, withNoExe, expectRejectNoRun } = fake

    describe('valid input: values handed to kriging.exe are the converted numbers (K4)', function() {

        itExe('2d: numeric strings are converted, rows are [x,y,z] and pred [x,y]', async function() {
            //K4: 檢測之值即使用之值, 數字字串轉為數值後才交給exe
            let ps = [
                { x: ' 0.1 ', y: '2e-1', z: '-.5' },
                { x: 1.1, y: '0.3', z: 2.5 },
                { x: '+1.2', y: 1.4, z: '3.5' },
                { x: 0.3, y: 1.5, z: 4.5 },
            ]
            let { r, runs } = await call(ps, [{ x: ' 0.5', y: '6e-1' }, { x: 0.7, y: 0.8 }])
            assert.strictEqual(runs.length, 1)
            assert.deepStrictEqual(runs[0].input.src, [[0.1, 0.2, -0.5], [1.1, 0.3, 2.5], [1.2, 1.4, 3.5], [0.3, 1.5, 4.5]])
            assert.deepStrictEqual(runs[0].input.pred, [[0.5, 0.6], [0.7, 0.8]])
            //回傳之x,y為轉值後之數值, z為exe之輸出(替身: (i+1)*1000加座標和)並依序對位
            assert.deepStrictEqual(r, [{ x: 0.5, y: 0.6, z: 1000 + 0.5 + 0.6 }, { x: 0.7, y: 0.8, z: 2000 + 0.7 + 0.8 }])
        })

        itExe('3d: rows are [x,y,z,v] and pred [x,y,z], numeric strings converted', async function() {
            let ps = P3({ x: '0.1', y: ' 0.2', z: '3e-1 ', v: '11' })
            let { r, runs } = await call(ps, T3)
            assert.deepStrictEqual(runs[0].input.src, [[0.1, 0.2, 0.3, 11], [1.1, 0.4, 0.5, 12], [1.2, 1.3, 0.6, 13], [0.7, 1.4, 1.5, 14], [0.8, 0.9, 1.6, 15]])
            assert.deepStrictEqual(runs[0].input.pred, [[0.5, 0.6, 0.7], [0.8, 0.9, 0.95]])
            assert.deepStrictEqual(r, [{ x: 0.5, y: 0.6, z: 0.7, v: 1000 + 0.5 + 0.6 + 0.7 }, { x: 0.8, y: 0.9, z: 0.95, v: 2000 + 0.8 + 0.9 + 0.95 }])
        })

        itExe('array-form points and custom key names give the same input', async function() {
            let a = await call([[0.1, 0.2, 1.5], [1.1, 0.3, 2.5], [1.2, 1.4, 3.5], [0.3, 1.5, 4.5]], [[0.5, 0.6]])
            assert.deepStrictEqual(a.runs[0].input, { src: [[0.1, 0.2, 1.5], [1.1, 0.3, 2.5], [1.2, 1.4, 3.5], [0.3, 1.5, 4.5]], pred: [[0.5, 0.6]] })
            assert.deepStrictEqual(a.r, [{ x: 0.5, y: 0.6, z: 1000 + 0.5 + 0.6 }])
            let b = await call([[0.1, 0.2, 0.3, 11], [1.1, 0.4, 0.5, 12], [1.2, 1.3, 0.6, 13], [0.7, 1.4, 1.5, 14]], [[0.5, 0.6, 0.7]])
            assert.deepStrictEqual(b.runs[0].input, { src: [[0.1, 0.2, 0.3, 11], [1.1, 0.4, 0.5, 12], [1.2, 1.3, 0.6, 13], [0.7, 1.4, 1.5, 14]], pred: [[0.5, 0.6, 0.7]] })
            let psKeys = P2().map((p) => ({ a: p.x, b: p.y, c: p.z }))
            let c = await call(psKeys, { a: 0.5, b: 0.6 }, { keyX: 'a', keyY: 'b', keyZ: 'c' })
            assert.deepStrictEqual(c.runs[0].input.src, [[0.1, 0.2, 1.5], [1.1, 0.3, 2.5], [1.2, 1.4, 3.5], [0.3, 1.5, 4.5]])
            assert.deepStrictEqual(c.r, { a: 0.5, b: 0.6, c: 1000 + 0.5 + 0.6 }) //psTar為單一物件時回傳單一物件
            let psKeys3 = P3().map((p) => ({ a: p.x, b: p.y, c: p.z, d: p.v }))
            let d = await call(psKeys3, [{ a: 0.5, b: 0.6, c: 0.7 }], { keyX: 'a', keyY: 'b', keyZ: 'c', keyV: 'd' })
            assert.strictEqual(d.runs[0].input.src[4][3], 15)
            assert.deepStrictEqual(d.r, [{ a: 0.5, b: 0.6, c: 0.7, d: 1000 + 0.5 + 0.6 + 0.7 }])
        })

        itExe('2d: an extra non-numeric v field or z on the targets is ignored (stays 2d)', async function() {
            let ps = P2().map((p, i) => ({ ...p, v: i === 0 ? 'abc' : '' }))
            let { runs } = await call(ps, [{ x: 0.5, y: 0.6, z: '' }])
            assert.deepStrictEqual(runs[0].input.pred, [[0.5, 0.6]])
            assert.strictEqual(runs[0].input.src[0].length, 3)
        })

        itExe('the temporary json files are in the temp folder, named w-kriging_fpIn_/fpOut_<pid>.<8 chars>.json, and removed after a run', async function() {
            let { runs } = await call(P2(), T2)
            let fps = [runs[0].arg.fpIn, runs[0].arg.fpOut]
            assert.deepStrictEqual(fps.map((v) => path.dirname(v)), [path.join(fdRoot, 'tmp'), path.join(fdRoot, 'tmp')])
            //篩選式須匹配實際使用之檔名, 下方之「無殘檔」才有鑑別力
            let ns = fps.map((v) => path.basename(v))
            assert.ok(ns.every((v) => RE_TMP.test(v)), `filter must match the names in use: ${ns.join(', ')}`)
            assert.match(ns[0], /^w-kriging_fpIn_/)
            assert.match(ns[1], /^w-kriging_fpOut_/)
            let ls = fs.readdirSync(path.join(fdRoot, 'tmp')).filter((v) => RE_TMP.test(v))
            assert.deepStrictEqual(ls, [])
        })

    })

    describe('invalid points: whole batch rejects with a fixed message, before kriging.exe (K4, V19, V20)', function() {

        //欄位表: [標籤, 2d或3d, 取得含該欄無效值之psSrc的函數, 欄位名稱]
        let FIELDS_SRC = [
            ['psSrc x (2d)', false, 'x'],
            ['psSrc y (2d)', false, 'y'],
            ['psSrc z (2d, the observation)', false, 'z'],
            ['psSrc x (3d)', true, 'x'],
            ['psSrc y (3d)', true, 'y'],
            ['psSrc z (3d, a coordinate)', true, 'z'],
            ['psSrc v (3d)', true, 'v'],
        ]
        for (let [label, is3d, field] of FIELDS_SRC) {
            it(`${label}: every kind of invalid value at the first, a middle and the last point`, async function() {
                let msg = (i) => `invalid psSrc[${i}]: must be a point with valid ${is3d ? 'x, y, z and v' : 'x, y and z'}`
                for (let [kind, bad] of BAD) {
                    for (let idx of [0, 2, (is3d ? 4 : 3)]) {
                        let ps = is3d ? P3() : P2()
                        ps[idx] = { ...ps[idx], [field]: bad }
                        await expectRejectNoRun(ps, is3d ? T3 : T2, {}, msg(idx), `${label} ${kind} at ${idx}`)
                    }
                }
            })
        }

        let FIELDS_TAR = [
            ['psTar x (2d)', false, 'x'],
            ['psTar y (2d)', false, 'y'],
            ['psTar x (3d)', true, 'x'],
            ['psTar y (3d)', true, 'y'],
            ['psTar z (3d)', true, 'z'],
        ]
        for (let [label, is3d, field] of FIELDS_TAR) {
            it(`${label}: every kind of invalid value in an array of targets and in a single target object`, async function() {
                let msg = (i) => `invalid psTar${i === null ? '' : `[${i}]`}: must be a point with valid ${is3d ? 'x, y and z' : 'x and y'}`
                for (let [kind, bad] of BAD) {
                    let base = is3d ? T3 : T2
                    for (let idx of [0, base.length - 1]) {
                        let tar = base.map((p) => ({ ...p }))
                        tar[idx][field] = bad
                        await expectRejectNoRun(is3d ? P3() : P2(), tar, {}, msg(idx), `${label} ${kind} at ${idx}`)
                    }
                    await expectRejectNoRun(is3d ? P3() : P2(), { ...base[0], [field]: bad }, {}, msg(null), `${label} ${kind} single`)
                }
            })
        }

        it('array-form points with invalid values are rejected the same way', async function() {
            await expectRejectNoRun([[0.1, 0.2, 1.5], [1.1, 0.2, Infinity], [1.2, 1.4, 3.5], [0.3, 1.5, 4.5]], T2, {}, 'invalid psSrc[1]: must be a point with valid x, y and z', 'array point')
            await expectRejectNoRun([[0.1, 0.2, 0.3, 11], [1.1, 0.4, 0.5, '0x10'], [1.2, 1.3, 0.6, 13]], [[0.5, 0.6, 0.7]], {}, 'invalid psSrc[1]: must be a point with valid x, y, z and v', 'array point 3d')
            await expectRejectNoRun(P2(), [[0.5, '-']], {}, 'invalid psTar[0]: must be a point with valid x and y', 'array target')
        })

        it('points that are not objects or arrays are invalid (no throw, string reject)', async function() {
            for (let bad of [5, 'abc', null, undefined, true, () => 1]) {
                let ps = P2()
                ps[1] = bad
                await expectRejectNoRun(ps, T2, {}, 'invalid psSrc[1]: must be a point with valid x, y and z', 'non-object point')
            }
        })

        //點須為一般物件或陣列: 帶有可讀出數字之其他種類(字串之字元、函數與類別實例之屬性、型別陣列之元素、繼承之屬性)不得被讀成座標
        class Pt {
            constructor() {
                this.x = 1
                this.y = 2
                this.z = 3
            }
        }
        let OTHERS = [
            ['numeric string', '123'],
            ['String object', Object('123')],
            ['function with fields', Object.assign(() => 1, { x: 1, y: 2, z: 3 })],
            ['class instance', new Pt()],
            ['typed array', new Float64Array([1, 2, 3])],
            ['object inheriting its fields', Object.create({ x: 1, y: 2, z: 3 })],
            ['Map', new Map([['x', 1], ['y', 2], ['z', 3]])],
        ]
        for (let [label, p] of OTHERS) {
            it(`a point given as ${label} is invalid even when numbers can be read from it`, async function() {
                let ps = P2()
                ps[0] = p
                await expectRejectNoRun(ps, T2, {}, 'invalid psSrc[0]: must be a point with valid x, y and z', `psSrc ${label}`)
                await expectRejectNoRun(P2(), [T2[0], p], {}, 'invalid psTar[1]: must be a point with valid x and y', `psTar ${label}`)
            })
        }

        it('an object without a prototype is a valid kind of point (its missing field is what is rejected)', async function() {
            let p = Object.assign(Object.create(null), { x: 1.1, y: 0.3, z: 2.5 })
            let q = Object.assign(Object.create(null), { x: 1.1, y: 0.3 })
            await expectRejectNoRun([p, q], T2, {}, 'invalid psSrc[1]: must be a point with valid x, y and z', 'null prototype')
        })

        it('an array holding only one invalid element is reported by index, not as a wrong type', async function() {
            for (let [label, bad] of [['{}', {}], ['null', null], ['undefined', undefined], ['empty string', ''], ['[]', []]]) {
                await expectRejectNoRun([bad], T2, {}, 'invalid psSrc[0]: must be a point with valid x, y and z', `psSrc [${label}]`)
                await expectRejectNoRun(P2(), [bad], {}, 'invalid psTar[0]: must be a point with valid x and y', `psTar [${label}]`)
            }
        })

        it('a single target object that is empty or not a plain object is an invalid point, without an index', async function() {
            for (let bad of [{}, new Pt(), Object.create({ x: 1, y: 2 })]) {
                await expectRejectNoRun(P2(), bad, {}, 'invalid psTar: must be a point with valid x and y', 'single target')
            }
        })

        it('empty arrays are rejected with their own fixed message', async function() {
            await expectRejectNoRun([], T2, {}, 'invalid psSrc: must be a non-empty array of points', 'psSrc []')
            await expectRejectNoRun(P2(), [], {}, 'invalid psTar: must be a point or a non-empty array of points', 'psTar []')
        })

        it('values that are not arrays (or objects) are rejected as a wrong type, including a revoked Proxy', async function() {
            let rv = Proxy.revocable([], {})
            rv.revoke()
            for (let bad of [undefined, null, 5, '123', true, {}, () => 1, new Float64Array(3), rv.proxy]) {
                await expectRejectNoRun(bad, T2, {}, 'psSrc is not an array', 'psSrc wrong type')
            }
            for (let bad of [undefined, null, 5, '123', true, () => 1, new Float64Array(3), rv.proxy]) {
                await expectRejectNoRun(P2(), bad, {}, 'psTar is not an object or array', 'psTar wrong type')
            }
        })

        it('an array whose length is not an integer from 0 to 4294967295 (a Proxy) can not be read: rejected as a wrong type, not shortened', async function() {
            let withLen = (arr, len) => new Proxy(arr, { get: (o, k) => (k === 'length' ? len() : o[k]) })
            for (let bad of ['3', '0', '', NaN, -1, 1.5, Infinity, 2 ** 32, 2 ** 53, undefined, null, true, 3n, [3]]) {
                let label = `length ${typeof bad} ${String(bad)}`
                await expectRejectNoRun(withLen(P2(), () => bad), T2, {}, 'psSrc is not an array', `psSrc ${label}`)
                await expectRejectNoRun(P2(), withLen(T2.slice(), () => bad), {}, 'psTar is not an object or array', `psTar ${label}`)
            }
            await expectRejectNoRun(withLen(P2(), boom), T2, {}, 'psSrc is not an array', 'psSrc throwing length')
            await expectRejectNoRun(P2(), withLen(T2.slice(), boom), {}, 'psTar is not an object or array', 'psTar throwing length')
            //長度恰為上限者為合法之長度: psSrc之種類通過而報psTar有誤(不讀取任何點)
            await expectRejectNoRun(withLen(P2(), () => 2 ** 32 - 1), 'x', {}, 'psTar is not an object or array', 'psSrc length 4294967295')
        })

        it('an array that reports fewer points than it has (a Proxy) can not be read: rejected, no point is silently left out', async function() {
            let withLen = (arr, n) => new Proxy(arr, { get: (o, k) => (k === 'length' ? n : o[k]) })
            for (let n of [0, 1, 3]) { //實有4個數據點
                await expectRejectNoRun(withLen(P2(), n), T2, {}, 'psSrc is not an array', `psSrc reports ${n} of 4`)
            }
            for (let n of [0, 1]) { //實有2個內插點
                await expectRejectNoRun(P2(), withLen(T2.slice(), n), {}, 'psTar is not an object or array', `psTar reports ${n} of 2`)
            }
            //對照: 多報者缺之元素為無效點; 不帶陷阱之Proxy照收(見下一案)
            await expectRejectNoRun(withLen(P2(), 5), T2, {}, 'invalid psSrc[4]: must be a point with valid x, y and z', 'psSrc reports 5 of 4')
            await expectRejectNoRun(P2(), withLen(T2.slice(), 3), {}, 'invalid psTar[2]: must be a point with valid x and y', 'psTar reports 3 of 2')
        })

        itExe('the length of an array is read once, and that many points are used', async function() {
            let n = 0
            let count = (arr) => new Proxy(arr, {
                get: (o, k) => {
                    n += k === 'length' ? 1 : 0
                    return k === 'length' && n > 2 ? 1 : o[k]
                },
            })
            let { r, runs } = await call(count(P2()), count(T2.slice()))
            assert.strictEqual(n, 2) //數據點、內插點各一次
            assert.strictEqual(runs[0].input.src.length, 4)
            assert.strictEqual(r.length, 2)
        })

        itExe('a single target object is judged like an element of an array: a plain object with a Symbol.toStringTag is a valid point, and the tag is not read', async function() {
            let n = 0
            let tagged = (p) => Object.defineProperty(p, Symbol.toStringTag, {
                enumerable: true,
                get: () => {
                    n++
                    return 'Point'
                },
            })
            let a = await call(P2(), tagged({ x: 0.5, y: 0.6 }))
            let b = await call(P2(), [tagged({ x: 0.5, y: 0.6 })])
            assert.deepStrictEqual(a.r, { x: 0.5, y: 0.6, z: 1000 + 0.5 + 0.6 })
            assert.deepStrictEqual(b.r, [a.r])
            assert.strictEqual(n, 0)
        })

        it('a tagged plain object with an invalid field is an invalid point; other objects keep their messages', async function() {
            await expectRejectNoRun(P2(), { x: 0.5, [Symbol.toStringTag]: 'Point' }, {}, 'invalid psTar: must be a point with valid x and y', 'tagged')
            for (let bad of [new Date(), new Map([['x', 1]]), /x/, new Error('x')]) {
                await expectRejectNoRun(P2(), bad, {}, 'psTar is not an object or array', 'built-in object')
            }
        })

        it('an array element whose getter throws is an invalid point: rejects with a string, not with the thrown Error', async function() {
            let ps = P2()
            Object.defineProperty(ps, 1, { enumerable: true, configurable: true, get: boom })
            await expectRejectNoRun(ps, T2, {}, 'invalid psSrc[1]: must be a point with valid x, y and z', 'throwing element of psSrc')
            let tar = T2.slice()
            Object.defineProperty(tar, 0, { enumerable: true, configurable: true, get: boom })
            await expectRejectNoRun(P2(), tar, {}, 'invalid psTar[0]: must be a point with valid x and y', 'throwing element of psTar')
        })

        itExe('every element and every field is read once, and the value checked is the value used', async function() {
            let nElem = 0
            let nField = 0
            let once = { y: 0.3, z: 2.5 }
            Object.defineProperty(once, 'x', { enumerable: true, get: () => (++nField === 1 ? 1.1 : Infinity) })
            let ps = P2()
            Object.defineProperty(ps, 1, { enumerable: true, configurable: true, get: () => (++nElem === 1 ? once : null) })
            let { runs } = await call(ps, T2)
            assert.deepStrictEqual(runs[0].input.src[1], [1.1, 0.3, 2.5])
            assert.deepStrictEqual([nElem, nField], [1, 1])
        })

        itExe('nothing but the elements 0 to length - 1 and the needed fields is read', async function() {
            let read = []
            let spy = (o, key) => Object.defineProperty(o, key, {
                enumerable: true,
                get: () => {
                    read.push(key)
                    return 9
                },
            })
            let src = spy([spy({ x: 0.1, y: 0.2, z: 1.5 }, 'undefined'), spy([1.1, 0.3, 2.5], '-1'), [1.2, 1.4, 3.5]], '-1')
            let { runs } = await call(src, spy([spy([0.5, 0.6], '-1')], '-1'))
            assert.deepStrictEqual(runs[0].input, { src: [[0.1, 0.2, 1.5], [1.1, 0.3, 2.5], [1.2, 1.4, 3.5]], pred: [[0.5, 0.6]] })
            assert.deepStrictEqual(read, [])
        })

        it('a point whose field getter throws is invalid, not an exception', async function() {
            let ps = P2()
            ps[2] = withBoom({ x: 1.2, y: 1.4 }, 'z')
            await expectRejectNoRun(ps, T2, {}, 'invalid psSrc[2]: must be a point with valid x, y and z', 'throwing getter in psSrc')
            let tar = [withBoom({ x: 0.5 }, 'y')]
            await expectRejectNoRun(P2(), tar, {}, 'invalid psTar[0]: must be a point with valid x and y', 'throwing getter in psTar')
        })

        itExe('fields that are not needed are not read: z of 2d targets and v of 3d targets may even throw', async function() {
            let a = await call(P2(), [withBoom({ x: 0.5, y: 0.6 }, 'z'), withBoom({ x: 0.7, y: 0.8 }, 'v')])
            assert.deepStrictEqual(a.runs[0].input.pred, [[0.5, 0.6], [0.7, 0.8]])
            let b = await call(P3(), [withBoom({ x: 0.5, y: 0.6, z: 0.7 }, 'v')])
            assert.deepStrictEqual(b.runs[0].input.pred, [[0.5, 0.6, 0.7]])
            //數據點之v須讀(判維度), 讀取拋錯者為無效點
            let ps = P2()
            ps[2] = withBoom({ x: 1.2, y: 1.4, z: 3.5 }, 'v')
            await expectRejectNoRun(ps, T2, {}, 'invalid psSrc[2]: must be a point with valid x, y and z', 'throwing v getter in psSrc')
        })

        it('the reject message never contains the value (V20)', async function() {
            let e = await rejectOf(kg(P2({ x: 0.3, y: 1.5, z: 'secret-9f3a' }), T2))
            assert.strictEqual(typeof e, 'string')
            assert.ok(!e.includes('secret-9f3a'), 'message must not echo the value')
        })

        it('invalid points are rejected before kriging.exe is obtained (V17): even when the executable is unavailable', async function() {
            //離線且快取與鏡像皆空: 取得執行檔會失敗(對照見withNoExe), 但無效點應先被拒
            await withNoExe(async () => {
                let e1 = await rejectOf(kg(P2({ x: 0.3, y: 1.5, z: Infinity }), T2))
                assert.strictEqual(e1, 'invalid psSrc[3]: must be a point with valid x, y and z')
                let e2 = await rejectOf(kg(P2(), [{ x: '0x10', y: 1 }]))
                assert.strictEqual(e2, 'invalid psTar[0]: must be a point with valid x and y')
            })
        })

    })

    describe('dimension: decided over all source points, never silently 2d (K4 dimension)', function() {

        let MSG3 = (i) => `invalid psSrc[${i}]: must be a point with valid x, y, z and v`

        it('3d data whose first point lacks a valid v is rejected at that point (not treated as 2d)', async function() {
            //首點之v缺欄、標記、null、非數字字串、Infinity、十六進位: 其餘點皆有v
            for (let bad of [undefined, '-', null, 'abc', Infinity, '0x10', '']) {
                let first = { x: 0.1, y: 0.2, z: 0.3 }
                if (bad !== undefined) {
                    first.v = bad
                }
                await expectRejectNoRun(P3(first), T3, {}, MSG3(0), `first v ${String(bad)}`)
            }
        })

        it('3d data lacking v at a middle or the last point is rejected at that point', async function() {
            for (let idx of [1, 2, 3, 4]) {
                let ps = P3()
                delete ps[idx].v
                await expectRejectNoRun(ps, T3, {}, MSG3(idx), `v missing at ${idx}`)
            }
        })

        it('data where only the last point has a v is 3d, so the points without v are rejected (first one reported)', async function() {
            let ps = P2().map((p) => ({ ...p }))
            ps[3].v = 99
            await expectRejectNoRun(ps, T3, {}, MSG3(0), 'only the last point has v')
        })

        it('3d data whose point has a valid v but an invalid z coordinate is rejected (not read as 2d)', async function() {
            let first = { x: 0.1, y: 0.2, z: '0x10', v: 11 }
            await expectRejectNoRun(P3(first), T3, {}, MSG3(0), 'first z hex with valid v')
        })

        itExe('3d targets need x, y and z; 2d data accepts targets without z', async function() {
            await expectRejectNoRun(P3(), [{ x: 0.5, y: 0.6 }], {}, 'invalid psTar[0]: must be a point with valid x, y and z', '3d target without z')
            let { runs } = await call(P2(), [{ x: 0.5, y: 0.6 }])
            assert.deepStrictEqual(runs[0].input.pred, [[0.5, 0.6]])
        })

        itExe('all points with a valid v is 3d (rows of 4, pred of 3); no point with a valid v is 2d (rows of 3, pred of 2)', async function() {
            let a = await call(P3(), T3)
            assert.ok(a.runs[0].input.src.every((row) => row.length === 4))
            assert.ok(a.runs[0].input.pred.every((row) => row.length === 3))
            let b = await call(P2(), T2)
            assert.ok(b.runs[0].input.src.every((row) => row.length === 3))
            assert.ok(b.runs[0].input.pred.every((row) => row.length === 2))
        })

    })

    describe('opt: nlags (K5) and the other keys (K3, V4)', function() {

        let handed = async (opt) => {
            let { runs } = await call(P2(), T2, opt)
            assert.strictEqual(runs.length, 1)
            return runs[0].arg.opt
        }

        //[給定值, 交給exe之nlags]: 須為不小於1之整數(整數字串亦可)才採用, 其餘(0、負數、小數、Infinity、NaN、十六進位字串、非數字、布林、null、undefined、陣列、物件、超過安全整數)取預設9
        let NLAGS = [
            [9, 9], [1, 1], [30, 30], ['5', 5], [' 6 ', 6], ['1e1', 10],
            [0, 9], [-3, 9], [2.7, 9], ['2.7', 9], [0.5, 9], [Infinity, 9], [-Infinity, 9], [NaN, 9], ['0x10', 9], ['Infinity', 9], ['abc', 9], ['', 9],
            [true, 9], [null, 9], [undefined, 9], [[], 9], [{}, 9], [[5], 9], [1e20, 9], [10n, 9],
        ]
        itExe('nlags: a valid integer (or integer string) is used as a number, everything else gives the default 9', async function() {
            for (let [given, exp] of NLAGS) {
                let o = await handed({ nlags: given })
                assert.strictEqual(o.nlags, exp, `nlags ${typeof given} ${(typeof given === 'number' || typeof given === 'string') ? String(given) : ''}`)
                assert.strictEqual(typeof o.nlags, 'number')
            }
        })

        itExe('variogram_model: the six supported names are used, anything else gives exponential', async function() {
            for (let v of ['linear', 'power', 'gaussian', 'spherical', 'exponential', 'hole-effect']) {
                assert.strictEqual((await handed({ variogram_model: v })).variogram_model, v)
            }
            for (let bad of ['abc', 'Gaussian', ' gaussian', 'custom', '', 5, null, undefined, true, {}, [], ['gaussian']]) {
                assert.strictEqual((await handed({ variogram_model: bad })).variogram_model, 'exponential')
            }
        })

        itExe('keyX, keyY, keyZ, keyV: a non-string or empty name gives the default key', async function() {
            for (let bad of ['', 5, null, true, {}, ['a']]) {
                let { runs } = await call(P3(), T3, { keyX: bad, keyY: bad, keyZ: bad, keyV: bad })
                assert.strictEqual(runs[0].input.src[0][3], 11)
            }
        })

        itExe('opt that is not a plain object is treated as not given (K3, V4): its keys are not read', async function() {
            let proto = { nlags: 7, variogram_model: 'gaussian', keyX: 'q' }
            class A {
                constructor() {
                    this.nlags = 7
                    this.variogram_model = 'gaussian'
                    this.keyX = 'q'
                }
            }
            let fn = () => 1
            fn.nlags = 7
            fn.variogram_model = 'gaussian'
            let arr = Object.assign([], { nlags: 7, variogram_model: 'gaussian' })
            let rv = Proxy.revocable({ nlags: 7 }, {})
            rv.revoke()
            let cases = [['class instance', new A()], ['object with a custom prototype', Object.create(proto)], ['function', fn], ['array', arr], ['revoked Proxy', rv.proxy], ['number', 5], ['string', 'abc'], ['null', null], ['undefined', undefined]]
            for (let [label, o] of cases) {
                let { runs } = await call(P2(), T2, o)
                assert.deepStrictEqual(runs[0].arg.opt, { variogram_model: 'exponential', nlags: 9 }, label)
            }
        })

        itExe('a key whose getter throws is treated as not given (no exception)', async function() {
            let o = withBoom(withBoom(withBoom({}, 'nlags'), 'variogram_model'), 'keyX')
            let { runs } = await call(P2(), T2, o)
            assert.deepStrictEqual(runs[0].arg.opt, { variogram_model: 'exponential', nlags: 9 })
        })

        itExe('opt.debug: an unexpected key value gives one fixed warning (no value), nothing is warned when debug is not true', async function() {
            getOptReader.resetWarned()
            let msgs = []
            let o = await handed({ nlags: 'x-secret-77', variogram_model: 5, debug: true, funLog: (m) => msgs.push(m) })
            assert.deepStrictEqual(o, { variogram_model: 'exponential', nlags: 9 })
            assert.deepStrictEqual(msgs.slice().sort(), [
                '[w-kriging WKriging] invalid opt.nlags: must be an integer of at least 1, using default 9',
                '[w-kriging WKriging] invalid opt.variogram_model: must be one of \'exponential\', \'linear\', \'power\', \'gaussian\', \'spherical\', \'hole-effect\', using default \'exponential\'',
            ])
            getOptReader.resetWarned()
            let msgs2 = []
            await handed({ nlags: 0, debug: 'true', funLog: (m) => msgs2.push(m) }) //debug須恰為true
            assert.deepStrictEqual(msgs2, [])
        })

        itExe('opt.debug: the four key names give one fixed warning each, naming the default key', async function() {
            getOptReader.resetWarned()
            let msgs = []
            let { runs } = await call(P3(), T3, { keyX: 5, keyY: '', keyZ: {}, keyV: true, debug: true, funLog: (m) => msgs.push(m) })
            assert.strictEqual(runs[0].input.src[0][3], 11) //四個鍵皆改用預設鍵名, 點照常讀得到
            assert.deepStrictEqual(msgs.slice().sort(), [
                '[w-kriging WKriging] invalid opt.keyV: must be a non-empty string, using default \'v\'',
                '[w-kriging WKriging] invalid opt.keyX: must be a non-empty string, using default \'x\'',
                '[w-kriging WKriging] invalid opt.keyY: must be a non-empty string, using default \'y\'',
                '[w-kriging WKriging] invalid opt.keyZ: must be a non-empty string, using default \'z\'',
            ])
        })

    })

    describe('input file write (K7): failure rejects with a fixed string, like every other reject of WKriging', function() {

        itExe('a temp folder under a file can not be created: rejects with a string (not an Error) carrying the code of creating the folder (ENOTDIR), without a path, and kriging.exe is not started', async function() {
            let fpFile = path.join(fdRoot, 'afile.txt')
            fs.writeFileSync(fpFile, 'x', 'utf8')
            let bk = { TEMP: process.env.TEMP, TMP: process.env.TMP }
            process.env.TEMP = path.join(fpFile, 'sub') //檔案之下無法建立資料夾(上層路徑含檔案), wsemi fsWriteText自1.9.112起回建立資料夾之錯誤碼ENOTDIR(先前吞掉而由其後之寫檔回ENOENT)
            process.env.TMP = path.join(fpFile, 'sub')
            try {
                fake.fk.reset()
                let e = await rejectOf(kg(P2(), T2))
                assert.strictEqual(typeof e, 'string', 'reject value must be a string')
                assert.strictEqual(e, '[ENOTDIR] failed to write the input file', 'fixed message with the code of creating the temp folder (its parent path is a file: wsemi returns the folder-creation error ENOTDIR)')
                assert.ok(!e.includes('afile') && !e.includes('sub'), 'no path')
                assert.strictEqual(fake.fk.runs().length, 0)
            }
            finally {
                process.env.TEMP = bk.TEMP
                process.env.TMP = bk.TMP
            }
        })

    })

    describe('output file read (K9): anything but a JSON array rejects with a fixed string and the temp files are removed', function() {

        //替身之模式: 不寫fpOut、寫出無法解析之文字、寫出JSON物件
        for (let mode of ['fake-noout', 'fake-badjson', 'fake-obj']) {
            itExe(`${mode}: rejects "output[] is not an array" (string) and leaves no temp file`, async function() {
                let { runs, e } = await (async () => {
                    fake.fk.reset()
                    let e = await rejectOf(fake.kgAs(mode, P2(), T2))
                    return { runs: fake.fk.runs(), e }
                })()
                assert.strictEqual(runs.length, 1, 'kriging.exe was started once')
                assert.strictEqual(e, 'output[] is not an array')
                let ls = fs.readdirSync(path.join(fdRoot, 'tmp')).filter((v) => RE_TMP.test(v))
                assert.deepStrictEqual(ls, [])
            })
        }

    })

})
