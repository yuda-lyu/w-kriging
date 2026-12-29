//測試用預載模組(node --import): 使process.platform為linux, 供unit-platform.test.mjs於Windows上驗各測試檔在非Windows時之註冊情形; 於非Windows上預載則無作用
if (process.platform === 'win32') {
    Object.defineProperty(process, 'platform', { ...Object.getOwnPropertyDescriptor(process, 'platform'), value: 'linux' })
}
