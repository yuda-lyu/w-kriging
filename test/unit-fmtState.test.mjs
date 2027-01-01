import assert from 'node:assert/strict'
import fmtState from '../src/fmtState.mjs'


//R-INPUT-01 規則 6: 執行檔之輸出放進拒絕訊息之前整理為單行, 遮憑證, 截長, 永不拋錯


describe('unit-fmtState', function() {

    it('at most 200 characters are kept, counted by code point, followed by ... when cut', function() {
        assert.equal(fmtState('a'.repeat(200)), 'a'.repeat(200))
        assert.equal(fmtState('a'.repeat(201)), 'a'.repeat(200) + '...')
        assert.equal(fmtState('中'.repeat(250)), '中'.repeat(200) + '...')
        assert.equal(fmtState('a'.repeat(199) + '😀' + 'b'), 'a'.repeat(199) + '😀...') //不切開代理對
    })

    it('the text becomes one line: each run of whitespace is one space, other control and format characters are ?', function() {
        let table = [
            ['  error: a\r\nb\tc\u{1b}[31md\u{0}e  ', 'error: a b c?[31md?e'],
            ['line1\nline2\r\n\r\nline3\t\tx\vy\fz\rw', 'line1 line2 line3 x y z w'],
            [' \t\r\n ', ''],
            ['a\u{85}b\u{9b}c\u{7f}d', 'a?b?c?d'],
            ['a\u{202e}b\u{2066}c\u{200b}d', 'a?b?c?d'],
            ['a\u{2028}b\u{2029}c\u{feff}d', 'a b c d'],
        ]
        for (let [v, expected] of table) {
            assert.equal(fmtState(v), expected, JSON.stringify(v))
        }
    })

    it('only the first 2000 characters are read; a credential across that point is masked as a whole', function() {
        assert.equal(fmtState('x' + ' '.repeat(1998) + 'yz'), 'x y') //恰含y(索引1999), 不含z
        assert.equal(fmtState('x' + ' '.repeat(1999) + 'yz'), 'x')
        let k = 'k'.repeat(3000)
        assert.equal(fmtState(`error: postgres://u1:${k}@db:5432/a end`), 'error: postgres://***')
        assert.equal(fmtState(`error: password=${k} end`), 'error: password=***')
    })

    it('credentials are masked also when control characters or line breaks are around them; paths are kept', function() {
        let s = fmtState('error: connect postgres://u1:pw1234@db:5432/a password=\u{202e}abc123 and\nBearer\n\ttok.en.1 end')
        for (let v of ['pw1234', 'abc123', 'tok.en.1']) {
            assert.ok(!s.includes(v), s)
        }
        assert.ok(s.startsWith('error: connect postgres://***@db:5432/a password=***'), s)
        let p = 'error: No such file or directory: \'C:\\data\\in.json\''
        assert.equal(fmtState(p), p)
    })

    it('the reject text of execProcess (always a string) keeps its prefix; any other value does not throw', function() {
        assert.equal(fmtState('code[1]:\nboom'), 'code[1]: boom')
        assert.equal(fmtState('code[1]:\n'), 'code[1]:')
        for (let v of [0, 12, true, {}, [], () => {}, Symbol('x'), Object.create(null)]) {
            assert.equal(typeof fmtState(v), 'string')
        }
        assert.equal(fmtState(undefined), '')
        assert.equal(fmtState(null), '')
    })

})
