import assert from 'assert/strict'
import { itExe, useFake } from './tools/useFake.mjs'


//欄位鍵名opt.keyX、keyY、keyZ、keyV(R-INPUT-01規則1、7): 鍵名直接取自有屬性、不解析為路徑; 四鍵(含預設)同名者拒絕, 惟只給keyZ且為'v'者為二維資料
//以替身exe驗「交給exe之輸入」, 拒絕案另驗未起執行檔(先於取得執行檔); 非Windows只執行拒絕案
//輸入空間表(軸): 點之形式(物件、陣列)×維度(二維、三維)×同名之兩鍵(6對)×給法(兩鍵皆給、只給前者而撞後者之預設、只給後者而撞前者之預設), 共72格, 逐格一案
let OPT_KEYS = ['keyX', 'keyY', 'keyZ', 'keyV']
let DEF = ['x', 'y', 'z', 'v']


//數據點與內插點之數值: 各欄之值逐筆相異; 二維每列3個(x,y,觀測值), 三維每列4個(x,y,z,觀測值)
let ROWS2 = [[0.1, 0.2, 11], [1.1, 0.3, 12], [1.2, 1.4, 13]]
let ROWS3 = [[0.1, 0.2, 0.3, 21], [1.1, 0.4, 0.5, 22], [1.2, 1.3, 0.6, 23]]
let TAR2 = [[0.5, 0.6]]
let TAR3 = [[0.5, 0.6, 0.7]]


//toObj, 陣列點轉物件點, names為各欄之鍵名(同名者後者覆寫前者)
let toObj = (rows, names) => rows.map((r) => Object.fromEntries(r.map((v, i) => [names[i], v])))


describe('unit-keys', function() {

    let { call, expectRejectNoRun } = useFake('unit-keys')

    describe('a field name is one name, taken from the own fields of the point', function() {

        itExe('names holding a dot or brackets are read and returned as they are, also when the same name read as a path leads to another value', async function() {
            //others, 同一物件另放依路徑可取到之不同值: 'c.x'為c內之x, 'a[0]'為a之第0個元素, '["x"]'為x, '.'與'[]'為名稱為空字串之(內層)欄位
            for (let [names, others] of [
                [['c.x', 'c.y', 'c.z', 'c.v'], { c: { x: 71, y: 72, z: 73, v: 74 } }],
                [['a[0]', 'a[1]', 'a[2]', 'a[3]'], { a: [71, 72, 73, 74] }],
                [['["x"]', '.', '[]', 'a..b'], { 'x': 71, '': Object.assign([73], { '': 72 }), 'a': { '': { b: 74 }, 'b': 75 } }],
            ]) {
                let opt = Object.fromEntries(OPT_KEYS.map((k, i) => [k, names[i]]))
                let mix = (rows) => toObj(rows, names).map((p) => ({ ...others, ...p }))
                let { r, runs } = await call(mix(ROWS3), mix(TAR3), opt)
                assert.deepEqual(runs[0].input, { src: ROWS3, pred: TAR3 })
                assert.deepEqual(r, [{ [names[0]]: 0.5, [names[1]]: 0.6, [names[2]]: 0.7, [names[3]]: 1000 + 0.5 + 0.6 + 0.7 }])
            }
        })

        it('a name holding a dot or brackets is never followed as a path into nested fields', async function() {
            let msg = 'invalid psSrc[0]: must be a point with valid x, y and z'
            await expectRejectNoRun(ROWS2.map(([x, y, z]) => ({ c: { x, y, z } })), [{ c: { x: 0.5, y: 0.6 } }], { keyX: 'c.x', keyY: 'c.y', keyZ: 'c.z' }, msg, 'nested by dots')
            await expectRejectNoRun(ROWS2.map(([x, y, z]) => ({ a: [x], y, z })), [{ a: [0.5], y: 0.6 }], { keyX: 'a[0]' }, msg, 'nested by brackets')
            //內插點亦同
            await expectRejectNoRun(ROWS2.map(([x, y, z]) => ({ 'c.x': x, y, z })), [{ c: { x: 0.5 }, y: 0.6 }], { keyX: 'c.x' }, 'invalid psTar[0]: must be a point with valid x and y', 'nested target')
        })

        it('object points are read by name only: fields named 0, 1, 2 do not stand in for a missing or invalid field', async function() {
            await expectRejectNoRun(ROWS2.map((r) => ({ ...r })), TAR2, {}, 'invalid psSrc[0]: must be a point with valid x, y and z', 'index fields')
            await expectRejectNoRun(ROWS2, [{ x: '-', y: 0.6, 0: 0.5 }], {}, 'invalid psTar[0]: must be a point with valid x and y', 'index field beside an invalid x')
        })

        itExe('array points are read by position only: neither the key names nor named fields of the array matter', async function() {
            let rows = ROWS2.map((r) => Object.assign(r.slice(), { x: 91, y: 92, z: 93 }))
            let a = await call(rows, TAR2)
            assert.deepEqual(a.runs[0].input.src, ROWS2)
            let b = await call(ROWS2, TAR2, { keyX: '1', keyY: '0', keyZ: 'length' })
            assert.deepEqual(b.runs[0].input, { src: ROWS2, pred: TAR2 })
            assert.deepEqual(b.r, [{ 1: 0.5, 0: 0.6, length: 1000 + 0.5 + 0.6 }])
        })

    })

    describe('two field names that are the same', function() {

        let msgOf = (i) => `invalid opt.${OPT_KEYS[i]}: must be different from the other field names`

        for (let form of ['object', 'array']) {
            for (let dim of ['2d', '3d']) {
                let rows = dim === '2d' ? ROWS2 : ROWS3
                let tar = dim === '2d' ? TAR2 : TAR3
                for (let i = 0; i < 4; i++) {
                    for (let j = i + 1; j < 4; j++) {
                        let gives = [
                            ['both given', { [OPT_KEYS[i]]: 'q', [OPT_KEYS[j]]: 'q' }, i],
                            [`only ${OPT_KEYS[i]} given`, { [OPT_KEYS[i]]: DEF[j] }, i],
                            [`only ${OPT_KEYS[j]} given`, { [OPT_KEYS[j]]: DEF[i] }, j],
                        ]
                        for (let [how, opt, iBad] of gives) {
                            let names = OPT_KEYS.map((k, n) => opt[k] || DEF[n])
                            let label = `${form} points, ${dim}, ${OPT_KEYS[i]} and ${OPT_KEYS[j]}, ${how}`

                            //只給keyZ而為keyV之預設'v': 二維資料, v為觀測值, 物件點不另讀第四欄; 三維之陣列點拒絕(同名)
                            if (i === 2 && j === 3 && how === 'only keyZ given' && !(form === 'array' && dim === '3d')) {
                                itExe(`${label}: 2d data whose observation is v`, async function() {
                                    let src = form === 'array' ? rows : dim === '2d' ? toObj(rows, ['x', 'y', 'v']) : toObj(rows, DEF)
                                    //物件點之觀測值取自v欄; 陣列點依位置取前三個元素
                                    let exp = form === 'array' ? rows.map((r) => r.slice(0, 3)) : rows.map((r) => [r[0], r[1], r[r.length - 1]])
                                    let { r, runs } = await call(src, form === 'array' ? tar : toObj(tar, DEF), opt)
                                    assert.deepEqual(runs[0].input, { src: exp, pred: [[0.5, 0.6]] })
                                    assert.deepEqual(r, [{ x: 0.5, y: 0.6, v: 1000 + 0.5 + 0.6 }])
                                })
                                continue
                            }

                            it(`${label}: rejected, naming ${OPT_KEYS[iBad]}`, async function() {
                                let src = form === 'array' ? rows : toObj(rows, names)
                                await expectRejectNoRun(src, form === 'array' ? tar : toObj(tar, names), opt, msgOf(iBad), label)
                            })
                        }
                    }
                }
            }
        }

        it('is checked before the points are read, and the given name is not in the message', async function() {
            await expectRejectNoRun([{ x: '-' }], [{}], { keyX: 'secret-name', keyV: 'secret-name' }, msgOf(0), 'all invalid')

            //讀取點(陣列之元素、點之欄位)之次數為0
            let n = 0
            let spy = (o, key, v) => Object.defineProperty(o, key, {
                enumerable: true,
                configurable: true,
                get: () => {
                    n++
                    return v
                },
            })
            let src = () => spy([{ x: 0.1, y: 0.2, z: 11 }, spy({ y: 0.3, z: 12 }, 'x', 1.1)], '0', { x: 0.1, y: 0.2, z: 11 })
            for (let [label, tar] of [['array', spy([{}], '0', { x: 0.5, y: 0.6 })], ['single object', spy({ y: 0.6 }, 'x', 0.5)]]) {
                await expectRejectNoRun(src(), tar, { keyX: 'a', keyY: 'a' }, msgOf(0), `${label}: same names`)
                assert.equal(n, 0, label)
            }
            //對照: 鍵名無誤時確實讀取
            await expectRejectNoRun(src(), [{}], {}, 'invalid psTar[0]: must be a point with valid x and y', 'different names')
            assert.equal(n, 2)
        })

        it('comes after the kind of both arguments and whether they are empty, and before every point', async function() {
            let opt = { keyX: 'a', keyY: 'a' }
            await expectRejectNoRun(5, 5, opt, 'psSrc is not an array', 'kind of psSrc')
            await expectRejectNoRun([], 5, opt, 'invalid psSrc: must be a non-empty array of points', 'empty psSrc')
            await expectRejectNoRun([5], 5, opt, 'psTar is not an object or array', 'kind of psTar')
            await expectRejectNoRun([5], [], opt, 'invalid psTar: must be a point or a non-empty array of points', 'empty psTar')
            await expectRejectNoRun([5], [5], opt, msgOf(0), 'names')
            await expectRejectNoRun([5], [5], { timeout: 0 }, 'invalid psSrc[0]: must be a point with valid x, y and z', 'points of psSrc')
            await expectRejectNoRun(ROWS2, [5], { timeout: 0 }, 'invalid psTar[0]: must be a point with valid x and y', 'points of psTar')
        })

        itExe('a target that also has a field v does not turn { keyZ: "v" } into 3d', async function() {
            let { r, runs } = await call(toObj(ROWS2, ['x', 'y', 'v']), [{ x: 0.5, y: 0.6, v: 0 }], { keyZ: 'v' })
            assert.deepEqual(runs[0].input, { src: ROWS2, pred: [[0.5, 0.6]] })
            assert.deepEqual(r, [{ x: 0.5, y: 0.6, v: 1000 + 0.5 + 0.6 }])
        })

        itExe('an unusable keyV counts as not given beside { keyZ: "v" }', async function() {
            for (let bad of [undefined, null, '', 5]) {
                let { runs } = await call(toObj(ROWS2, ['x', 'y', 'v']), [{ x: 0.5, y: 0.6 }], { keyZ: 'v', keyV: bad })
                assert.deepEqual(runs[0].input.src, ROWS2)
            }
        })

        itExe('names that were swapped but stay different are accepted', async function() {
            let names = ['y', 'x', 'v', 'z']
            let { r, runs } = await call(toObj(ROWS3, names), toObj(TAR3, names), { keyX: 'y', keyY: 'x', keyZ: 'v', keyV: 'z' })
            assert.deepEqual(runs[0].input, { src: ROWS3, pred: TAR3 })
            assert.deepEqual(r, [{ y: 0.5, x: 0.6, v: 0.7, z: 1000 + 0.5 + 0.6 + 0.7 }])
        })

    })

})
