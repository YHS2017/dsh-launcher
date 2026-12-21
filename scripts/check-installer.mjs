// 校验安装包里确实编入了自定义 NSIS 逻辑，且没有把 dsh 副本打进安装包。
//
// 这项必须显式验：nsis.include 的路径相对 directories.buildResources 解析，
// 写错时 electron-builder 既不报错也不警告——安装包照常生成、体积正常、
// 能装能用，只是自定义安装逻辑从未编进去。图标缓存刷新与安装时拉取 dsh
// 都会静静失效，而构建日志里找不到任何线索。
//
// 判据是 release/builder-debug.yml——electron-builder 每次构建都会把它
// 真正交给 makensis 的完整脚本原样写进去，是权威记录。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const releaseDir = join(root, 'release')

if (!existsSync(releaseDir)) {
  console.error('✗ 未找到 release 目录，请先 npm run pack')
  process.exit(1)
}

// 取最新生成的安装包，避免 release 里留着旧版本产物时误验旧包。
const setups = readdirSync(releaseDir)
  .filter(f => f.endsWith('.exe') && f.includes('Setup'))
  .map(f => ({ name: f, mtime: statSync(join(releaseDir, f)).mtimeMs }))
  .sort((a, b) => b.mtime - a.mtime)
const setup = setups[0]?.name
if (setup === undefined) {
  console.error('✗ 未找到安装包，请先 npm run pack')
  process.exit(1)
}

const debugFile = join(releaseDir, 'builder-debug.yml')
if (!existsSync(debugFile)) {
  console.error('✗ 未找到 release/builder-debug.yml，无法确认编入内容')
  console.error('  它由 electron-builder 在构建时写出；请重新 npm run pack')
  process.exit(1)
}

const script = readFileSync(debugFile, 'utf8')

// npm run pack:dir 也会重写 builder-debug.yml，但 --dir 模式根本不生成 NSIS 脚本。
// 此时 release/ 里可能还留着上一次完整打包的安装包，两者对不上：安装包本身没问题，
// 判据却已经被覆盖掉了。必须把"无从判定"和"确实没编进去"区分开，否则这里会对着
// 一个完好的安装包报假失败。
if (!script.includes('nsis:')) {
  console.error('✗ 无从判定：release/builder-debug.yml 里没有 NSIS 脚本')
  console.error('  上一次构建是 npm run pack:dir（--dir 模式不生成安装包），判据已被覆盖。')
  console.error('  请先 npm run pack 出一次完整安装包再验。')
  process.exit(1)
}

const nshPath = join(root, 'build', 'installer.nsh')
const nsh = existsSync(nshPath) ? readFileSync(nshPath, 'utf8') : ''
const fetchScriptPath = join(root, 'build', 'bin', 'install-dsh.ps1')
const fetchScript = existsSync(fetchScriptPath) ? readFileSync(fetchScriptPath, 'utf8') : ''
const fetchScriptBytes = existsSync(fetchScriptPath) ? readFileSync(fetchScriptPath) : Buffer.alloc(0)
const fetchScriptAsciiOnly = [...fetchScriptBytes].every(b => b < 0x80)

const checks = [
  // 生成的 NSIS 脚本里必须真的 include 了我们的 installer.nsh。
  ['installer.nsh 已被 include', /!include\s+"[^"]*build[^"]*installer\.nsh"/.test(script)],
  ['安装钩子 customInstall', /!macro\s+customInstall/.test(nsh)],
  ['卸载钩子 customUnInstall', /!macro\s+customUnInstall/.test(nsh)],
  ['图标缓存刷新调用', /shell32::SHChangeNotify/.test(nsh)],
  // 安装加 PATH、卸载移除，两条都得在——少一条就是装了删不干净或删了装不上。
  ['安装时把 bin 加进 PATH', /path-setup\.ps1[^\r\n]*-Action add\b/.test(nsh)],
  ['卸载时从 PATH 移除', /path-setup\.ps1[^\r\n]*-Action remove\b/.test(nsh)],
  // 安装时下载 dsh 与下载源选择页。
  ['自定义页钩子 customPageAfterChangeDir', /!macro\s+customPageAfterChangeDir/.test(nsh)],
  ['下载源选择页使用 nsDialogs', /nsDialogs::Create/.test(nsh) && /NSD_CreateCheckbox/.test(nsh)],
  ['静默默认使用国内镜像', /customInit[\s\S]*?StrCpy\s+\$dshUseMirror\s+"1"/.test(nsh)],
  ['国内镜像开关生效', /registry\.npmmirror\.com/.test(nsh) && /dshUseMirror/.test(nsh)],
  ['customInstall 调用 install-dsh.ps1', /install-dsh\.ps1/.test(nsh) && /-Source\s+\$2/.test(nsh)],
  ['install-dsh.ps1 在位且为纯 ASCII', fetchScript.length > 0 && fetchScriptAsciiOnly],
  ['install-dsh.ps1 提供官方源与国内镜像', /registry\.npmjs\.org/.test(fetchScript) && /registry\.npmmirror\.com/.test(fetchScript)],
]

// 安装包不应再内置 dsh 副本；它应由安装器在安装时下载。
const unpacked = join(releaseDir, 'win-unpacked')
const bundledDsh = join(unpacked, 'resources', 'dsh-bundled')
checks.push(['解压产物不再内置 dsh 副本', !existsSync(bundledDsh)])
checks.push(['解压产物仍内置 Node 运行时', existsSync(join(unpacked, 'resources', 'runtime', 'node', 'node.exe'))])
checks.push(['解压产物包含安装脚本 install-dsh.ps1', existsSync(join(unpacked, 'bin', 'install-dsh.ps1'))])

let ok = true
for (const [label, found] of checks) {
  console.log(`${found ? '✓' : '✗'} ${label}`)
  if (!found) ok = false
}

if (!ok) {
  console.error('\n✗ 安装包自定义逻辑或资源布局校验失败')
  console.error('  检查 electron-builder.yml 的 nsis.include / extraResources 与 build/installer.nsh')
  process.exit(1)
}
console.log(`\n✓ 安装包已编入自定义安装逻辑（${setup}）`)
