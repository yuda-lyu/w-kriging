import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { spawnSync } from 'child_process'


//替身克利金執行檔(測試用, 不需真kriging.exe與Python): 以Windows內建之.NET Framework C#編譯器產生一支kriging.exe替身, 配合模擬安裝夾(只含src/*.mjs, bin/manifest.json, package.json;
//  清單之sha256與大小改為替身者)與本機鏡像, 使WKriging()走完整之真實流程(經ensureBins校驗取得執行檔, 實際起行程, 實際寫入與讀出json交換檔),
//  用於驗「交給exe之輸入」(真exe起動慢, 且無法觀察其收到之輸入)
//  介面同srcPython/kriging.py: 單一引數為base64之JSON({ fpIn, fpOut, opt }), fpIn為{ src, pred }之JSON; 輸出fpOut為與pred等長之JSON陣列, 第i筆值為(i+1)*1000加上pred[i]各座標之和(確定性, 可驗對位),
//  stdout印'success'; src與pred內任一值為null時同真exe之float(None)失敗: 不寫fpOut, stdout印'error: ...', 離開碼0
//  依環境變數FAKE_KRIGING_MODE之值切換行為(由useFake.mjs之kgAs設定; 不用WKriging之選項切換, 選項之無效值於入口即被改為預設而到不了exe): 'fake-noout'(不寫fpOut)、'fake-badjson'(寫出無法解析之文字)、'fake-obj'(寫出非陣列之JSON物件)、'fake-exit'(不寫fpOut, 離開碼3)、
//    'fake-exit-dirty'(同fake-exit, 而所印者含控制字元、多行、憑證、路徑且超過200字元)、'fake-str'(寫出一個字串, 含換行、憑證且超過200字元)、'fake-tmp'(於所得之暫存資料夾留下_MEI<pid>2而照常完成)、
//    'fake-nan'、'fake-inf'、'fake-neginf'(第2筆為python json.dumps所寫之NaN、Infinity、-Infinity)、'fake-null'(第2筆為null)、'fake-short'(少最後一筆)、
//    'fake-hang'(模擬真exe卡住: 於所得之暫存資料夾(GetTempPath, 同真exe)建_MEI<pid>2(解壓資料夾), 起一個子行程, 寫出半截之fpOut, 把兩個pid寫入exe旁往上三層之hang.pid, 然後等待至多12秒); 其餘值照常
//  每次執行把收到之引數JSON與fpIn原文附加於exe旁往上三層之runs.log(各以'ARG '、'IN '起頭,各一行)
let csSource = `
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

class FakeKriging {
    static double Num(object v) {
        if (v == null) { throw new Exception("float() argument must be a string or a number, not NoneType"); }
        return Convert.ToDouble(v, CultureInfo.InvariantCulture);
    }
    static void Hang(string fpOut, UTF8Encoding utf8) {
        int pid = Process.GetCurrentProcess().Id;
        string fd = Path.Combine(Path.GetTempPath(), "_MEI" + pid + "2");
        Directory.CreateDirectory(Path.Combine(fd, "lib"));
        File.WriteAllText(Path.Combine(fd, "lib", "a.dll"), "x", utf8);
        File.WriteAllText(fpOut, "[1,", utf8);
        ProcessStartInfo si = new ProcessStartInfo(Process.GetCurrentProcess().MainModule.FileName, "fake-child");
        si.UseShellExecute = false;
        si.CreateNoWindow = true;
        Process c = Process.Start(si);
        File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "..", "..", "hang.pid"), pid + " " + c.Id, utf8);
        Thread.Sleep(12000);
    }
    static int Main(string[] args) {
        if (args.Length == 1 && args[0] == "fake-child") { Thread.Sleep(12000); return 0; }
        try {
            if (args.Length != 1) { Console.WriteLine("error: invalid length of argv"); return 0; }
            UTF8Encoding utf8 = new UTF8Encoding(false);
            string json = Encoding.UTF8.GetString(Convert.FromBase64String(args[0]));
            JavaScriptSerializer ser = new JavaScriptSerializer();
            ser.MaxJsonLength = int.MaxValue;
            Dictionary<string, object> o = ser.Deserialize<Dictionary<string, object>>(json);
            string fpIn = (string)o["fpIn"];
            string fpOut = (string)o["fpOut"];
            string content = File.ReadAllText(fpIn, utf8);
            string fpLog = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "..", "..", "runs.log");
            File.AppendAllText(fpLog, "ARG " + json + "\\n" + "IN " + content + "\\n", utf8);
            string mode = Environment.GetEnvironmentVariable("FAKE_KRIGING_MODE") ?? "";
            Dictionary<string, object> rin = ser.Deserialize<Dictionary<string, object>>(content);
            IList src = (IList)rin["src"];
            IList pred = (IList)rin["pred"];
            foreach (IList t in src) { foreach (object v in t) { Num(v); } }
            if (mode == "fake-hang") { Hang(fpOut, utf8); return 0; }
            Dictionary<string, string> bad = new Dictionary<string, string>() { { "fake-nan", "NaN" }, { "fake-inf", "Infinity" }, { "fake-neginf", "-Infinity" }, { "fake-null", "null" } };
            StringBuilder sb = new StringBuilder("[");
            int n = mode == "fake-short" ? pred.Count - 1 : pred.Count;
            for (int i = 0; i < n; i++) {
                double s = (i + 1) * 1000.0;
                foreach (object v in (IList)pred[i]) { s += Num(v); }
                if (i > 0) { sb.Append(","); }
                sb.Append(i == 1 && bad.ContainsKey(mode) ? bad[mode] : s.ToString("R", CultureInfo.InvariantCulture));
            }
            sb.Append("]");
            if (mode == "fake-exit") { Console.WriteLine("fake-exit"); return 3; }
            if (mode == "fake-exit-dirty") { Console.Write("fake-exit \\u0007 line1\\r\\n\\tline2 http://user:pw-9f3a@127.0.0.1/a password=pw-7c1d C:\\\\data\\\\in.json " + new string('k', 400)); return 3; }
            if (mode == "fake-str") { File.WriteAllText(fpOut, "\\"line1\\\\nline2 password=pw-7c1d " + new string('k', 400) + "\\"", utf8); Console.WriteLine("success"); return 0; }
            if (mode == "fake-tmp") { string fd = Path.Combine(Path.GetTempPath(), "_MEI" + Process.GetCurrentProcess().Id + "2"); Directory.CreateDirectory(fd); File.WriteAllText(Path.Combine(fd, "a.dll"), "x", utf8); }
            if (mode == "fake-noout") { Console.WriteLine("error: fake-noout"); return 0; }
            if (mode == "fake-badjson") { File.WriteAllText(fpOut, "{bad", utf8); Console.WriteLine("success"); return 0; }
            if (mode == "fake-obj") { File.WriteAllText(fpOut, "{\\"a\\":1}", utf8); Console.WriteLine("success"); return 0; }
            File.WriteAllText(fpOut, sb.ToString(), utf8);
            Console.WriteLine("success");
        }
        catch (Exception ex) {
            Console.WriteLine("error: " + ex.Message);
        }
        return 0;
    }
}
`


//STUB_REJECT, buildStubPkg之ensureBins替身所給之拒絕字串
let STUB_REJECT = '[E_STUB] the stand-in never provides kriging.exe'


let fpCsc = path.join(process.env.windir || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')


//buildFakePkg, 於fdRoot內建立: 替身exe, 本機鏡像, 模擬安裝夾pkg/(src/*.mjs取自srcDir, 預設'src', 相對於呼叫當下之工作目錄即套件根)
//  回傳{ fpModule(模擬安裝夾之src/WKriging.mjs), env(使ensureBins自鏡像取得), fdCache, runs(), reset() }; 編不出替身即拋錯(測試失敗, 不略過)
//  hangPids()回傳fake-hang所記之[pid, 子行程pid], 未曾執行至懸置者為null
//  runs.log位於fdRoot(替身exe執行於快取<fdCache>/<pkg>/<sha256>/內, 往上三層即fdRoot), runs()回傳各次收到之{ arg(引數物件), inRaw(fpIn原文), input(fpIn解析結果) }
function buildFakePkg(fdRoot, opt = {}) {
    let srcDir = opt.srcDir || 'src'
    let fdBuild = path.join(fdRoot, 'build')
    fs.mkdirSync(fdBuild, { recursive: true })
    let fpCs = path.join(fdBuild, 'fake-kriging.cs')
    let fpExe = path.join(fdBuild, 'kriging.exe')
    fs.writeFileSync(fpCs, csSource, 'utf8')
    let r = spawnSync(fpCsc, ['/nologo', '/target:exe', '/r:System.Web.Extensions.dll', `/out:${fpExe}`, fpCs], { windowsHide: true, encoding: 'utf8', timeout: 60000 })
    if (r.status !== 0 || !fs.existsSync(fpExe)) {
        throw new Error(`can not compile the fake kriging: status=${r.status} ${r.error ? r.error.message : ''} ${r.stdout || ''}${r.stderr || ''}`)
    }
    let bytes = fs.readFileSync(fpExe)
    let sha256 = crypto.createHash('sha256').update(bytes).digest('hex')

    let manifest = JSON.parse(fs.readFileSync('bin/manifest.json', 'utf8'))
    manifest.files[0].sha256 = sha256
    manifest.files[0].size = bytes.length

    let fdPkg = path.join(fdRoot, 'pkg')
    fs.mkdirSync(path.join(fdPkg, 'src'), { recursive: true })
    fs.mkdirSync(path.join(fdPkg, 'bin'), { recursive: true })
    for (let fn of fs.readdirSync(srcDir).filter((v) => v.endsWith('.mjs'))) {
        fs.copyFileSync(path.join(srcDir, fn), path.join(fdPkg, 'src', fn))
    }
    fs.writeFileSync(path.join(fdPkg, 'bin', 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8')
    fs.copyFileSync('package.json', path.join(fdPkg, 'package.json'))

    let fdMirror = path.join(fdRoot, 'mirror')
    fs.mkdirSync(path.join(fdMirror, manifest.pkg, sha256), { recursive: true })
    fs.copyFileSync(fpExe, path.join(fdMirror, manifest.pkg, sha256, manifest.files[0].name))

    let fdCache = path.join(fdRoot, 'cache')
    let fpLog = path.join(fdRoot, 'runs.log')
    return {
        fpModule: path.join(fdPkg, 'src', 'WKriging.mjs'),
        env: { W_BIN_MIRROR: fdMirror, W_BIN_CACHE: fdCache, W_BIN_OFFLINE: '1' },
        fdCache,
        runs: () => {
            if (!fs.existsSync(fpLog)) {
                return []
            }
            let ls = fs.readFileSync(fpLog, 'utf8').split('\n').filter((v) => v !== '')
            let rs = []
            for (let i = 0; i + 1 < ls.length; i += 2) {
                let inRaw = ls[i + 1].slice(3)
                rs.push({ arg: JSON.parse(ls[i].slice(4)), inRaw, input: JSON.parse(inRaw) })
            }
            return rs
        },
        reset: () => {
            fs.rmSync(fpLog, { force: true })
            fs.rmSync(path.join(fdRoot, 'hang.pid'), { force: true })
        },
        hangPids: () => {
            let fp = path.join(fdRoot, 'hang.pid')
            return fs.existsSync(fp) ? fs.readFileSync(fp, 'utf8').split(' ').map(Number) : null
        },
    }
}


//buildStubPkg, 非Windows用(無法編譯與執行替身exe): 於fdRoot內建立模擬安裝夾, 其ensureBins.mjs換成只記錄被呼叫次數並拒絕之替身, 供只驗「取得執行檔之前即拒絕」之案
//  回傳之形狀同buildFakePkg, runs()之長度為ensureBins被呼叫之次數(取得執行檔即視為將起行程)
function buildStubPkg(fdRoot, opt = {}) {
    let srcDir = opt.srcDir || 'src'
    let fdSrc = path.join(fdRoot, 'pkg', 'src')
    fs.mkdirSync(fdSrc, { recursive: true })
    for (let fn of fs.readdirSync(srcDir).filter((v) => v.endsWith('.mjs') && v !== 'ensureBins.mjs')) {
        fs.copyFileSync(path.join(srcDir, fn), path.join(fdSrc, fn))
    }
    fs.writeFileSync(path.join(fdSrc, 'ensureBins.mjs'), `export default async () => {\n    globalThis.wkStubRuns.push('ensureBins')\n    throw Object.assign(new Error('stub'), { rejectText: '${STUB_REJECT}' })\n}\n`, 'utf8')
    globalThis.wkStubRuns = []
    return {
        fpModule: path.join(fdSrc, 'WKriging.mjs'),
        env: {},
        fdCache: '',
        runs: () => globalThis.wkStubRuns.slice(),
        reset: () => {
            globalThis.wkStubRuns = []
        },
        hangPids: () => null,
    }
}


export { buildFakePkg, buildStubPkg, STUB_REJECT }
