
//waitUntil, 輪詢至fn回傳真值或逾時, 回傳最後一次之值(測試用; 以條件同步, 不以固定延時)
//  逾時之案驗「行程已結束、專用之暫存資料夾已刪」須經此: 終止後逾3秒仍未結束者(整機忙碌時終止本身即可能如此), execProcess先回覆, 待其結束後才刪除該資料夾, 回覆當下可能還在
async function waitUntil(fn, timeoutMs = 30000, gapMs = 20) {
    let t0 = Date.now()
    while (true) {
        let v = fn()
        if (v || Date.now() - t0 > timeoutMs) {
            return v
        }
        await new Promise((resolve) => setTimeout(resolve, gapMs))
    }
}


export default waitUntil
