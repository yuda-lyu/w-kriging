import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { spawnSync } from 'child_process'


//替身克利金執行檔(測試用, 不需真kriging.exe與Python): 以Windows內建之.NET Framework C#編譯器產生一支kriging.exe替身, 配合模擬安裝夾(只含src/*.mjs, bin/manifest.json, package.json;
//  清單之sha256與大小改為替身者)與本機鏡像, 使WKriging()走完整之真實流程(經ensureBins校驗取得執行檔, 實際起行程, 實際寫入與讀出json交換檔),
//  用於驗「交給exe之輸入」(真exe起動慢, 且無法觀察其收到之輸入)
//  介面同srcPython/kriging.py: 單一引數為base64之JSON({ fpIn, fpOut, opt }), fpIn為{ src, pred }之JSON; 輸出fpOut為與pred等長之JSON陣列, 第i筆值為(i+1)*1000加上pred[i]各座標之和(確定性, 可驗對位),
//  stdout印'success'; src與pred內任一值為null時同真exe之float(None)失敗: 不寫fpOut, stdout印'error: ...', 離開碼0
//  依opt.variogram_model之值(程式常數)切換行為: 'fake-noout'(不寫fpOut)、'fake-badjson'(寫出無法解析之文字)、'fake-obj'(寫出非陣列之JSON物件); 其餘值照常
//  每次執行把收到之引數JSON與fpIn原文附加於exe旁往上三層之runs.log(各以'ARG '、'IN '起頭,各一行)
let csSource = `
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

class FakeKriging {
    static double Num(object v) {
        if (v == null) { throw new Exception("float() argument must be a string or a number, not NoneType"); }
        return Convert.ToDouble(v, CultureInfo.InvariantCulture);
    }
    static int Main(string[] args) {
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
            Dictionary<string, object> opt = (Dictionary<string, object>)o["opt"];
            string mode = opt.ContainsKey("variogram_model") ? Convert.ToString(opt["variogram_model"]) : "";
            Dictionary<string, object> rin = ser.Deserialize<Dictionary<string, object>>(content);
            IList src = (IList)rin["src"];
            IList pred = (IList)rin["pred"];
            foreach (IList t in src) { foreach (object v in t) { Num(v); } }
            StringBuilder sb = new StringBuilder("[");
            for (int i = 0; i < pred.Count; i++) {
                double s = (i + 1) * 1000.0;
                foreach (object v in (IList)pred[i]) { s += Num(v); }
                if (i > 0) { sb.Append(","); }
                sb.Append(s.ToString("R", CultureInfo.InvariantCulture));
            }
            sb.Append("]");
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


let fpCsc = path.join(process.env.windir || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')


//buildFakePkg, 於fdRoot內建立: 替身exe, 本機鏡像, 模擬安裝夾pkg/(src/*.mjs取自srcDir, 預設'src', 相對於呼叫當下之工作目錄即套件根)
//  回傳{ fpModule(模擬安裝夾之src/WKriging.mjs), env(使ensureBins自鏡像取得), fdCache, runs(), reset() }; 編不出替身即拋錯(測試失敗, 不略過)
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
        },
    }
}


export { buildFakePkg }
