import assert from 'assert/strict'
import path from 'path'
import { spawnSync } from 'child_process'
import { pathToFileURL } from 'url'


//非Windows上執行測試時(如CI之ubuntu), 需執行檔之案須照常註冊並標示略過(pending), 只驗輸入檢查之案須實際執行, 不得註冊0案而仍算通過(R-TEST-PLATFORM-01)
//以子行程另起mocha, 預載test/tools/setPosix.mjs使process.platform為linux; W_KRIGING_TEST_DIR可指向另一份test資料夾(舊版副本), 供修改前之紅燈驗證
let fdTest = process.env.W_KRIGING_TEST_DIR || 'test'


function run(fns, mode = ['--no-parallel']) {
    let args = [
        '--import', pathToFileURL(path.resolve('test/tools/setPosix.mjs')).href,
        path.resolve('node_modules/mocha/bin/mocha.js'), ...mode, '--reporter', 'json', '--timeout', '60000',
        ...fns.map((v) => `${fdTest}/${v}`),
    ]
    //W_KRIGING_TEST_TAG, 接於夾具夾名之後: 子行程與主行程可能同時跑同一個測試檔, 共用同名之夾者其before、after會刪掉對方正在用的檔
    let env = { ...process.env, W_KRIGING_TEST_TAG: '-platform' }
    let r = spawnSync(process.execPath, args, { windowsHide: true, encoding: 'utf8', timeout: 120000, maxBuffer: 64 * 1024 * 1024, env })
    let i = r.stdout.indexOf('{\n  "stats"')
    assert.ok(i >= 0, `no report: status[${r.status}] ${r.stderr.slice(0, 500)}`)
    let { stats, failures } = JSON.parse(r.stdout.slice(i))
    return { tests: stats.tests, passes: stats.passes, pending: stats.pending, failures: failures.map((v) => `${v.fullTitle}: ${v.err.message}`) }
}


describe('unit-platform', function() {
    this.timeout(180000)

    it('tests that need the real executable are registered and shown as pending on other systems', function() {
        for (let [fn, n] of [['2d.test.mjs', 2], ['3d.test.mjs', 1], ['api-exe.test.mjs', 3]]) {
            assert.deepEqual(run([fn]), { tests: n, passes: 0, pending: n, failures: [] }, fn)
        }
    })

    it('tests of the input checks run on other systems, only those that start an executable are pending', function() {
        for (let fn of ['unit-input.test.mjs', 'unit-keys.test.mjs', 'unit-output.test.mjs', 'unit-rejectText.test.mjs']) {
            let r = run([fn])
            assert.deepEqual(r.failures, [], fn)
            assert.ok(r.passes > 0, `${fn}: no test was run`)
            assert.equal(r.passes + r.pending, r.tests, fn)
            assert.equal(r.pending > 0, fn !== 'unit-rejectText.test.mjs', `${fn}: pending ${r.pending}`)
        }
    })

    //平行模式之工作者行程會依序執行多檔: 2個工作者執行6檔, 必有工作者執行2檔以上; 共用輔助若存下第一檔之it, 其後各檔之案會不見而仍算通過
    it('running the files in parallel registers as many tests as running them one by one', function() {
        let fns = ['2d.test.mjs', '3d.test.mjs', 'api-exe.test.mjs', 'unit-input.test.mjs', 'unit-keys.test.mjs', 'unit-output.test.mjs']
        let one = run(fns)
        let par = run(fns, ['--parallel', '--jobs', '2'])
        assert.deepEqual(par, one)
        assert.ok(one.pending > 6, `pending ${one.pending}`)
    })

})
