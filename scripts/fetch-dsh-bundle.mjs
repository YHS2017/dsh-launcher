// 开发用：把最新版 dsh 安装到 resources/dsh-bundled，方便 npm run dev 与本地验证。
// 正式安装包不再包含这份副本，安装器会在安装时从 npm 在线获取。
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const target = join(root, 'resources', 'dsh-bundled')
const packageRoot = join(target, 'node_modules', '@deepseek-ai', 'dsh')
const registry = process.env.DSH_NPM_REGISTRY ?? 'https://registry.npmjs.org'

async function latestVersion() {
  const response = await fetch(`${registry.replace(/\/$/, '')}/@deepseek-ai%2Fdsh`, {
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`查询 dsh 最新版本失败：HTTP ${response.status}`)
  const payload = await response.json()
  const version = payload['dist-tags']?.latest
  if (typeof version !== 'string') throw new Error('registry 未返回 dsh 的 latest 版本')
  return version
}

const version = process.argv[2] ?? await latestVersion()

if (existsSync(join(packageRoot, 'lib', 'bin.js'))) {
  const installed = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')).version
  if (installed === version) {
    console.log(`开发用 dsh 副本已是 ${version}，跳过安装`)
    process.exit(0)
  }
}

// 版本变化时整棵清空重装，避免旧版本残留的包混进新依赖树。
rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
writeFileSync(
  join(target, 'package.json'),
  `${JSON.stringify({ name: 'dsh-bundled', version: '0.0.0', private: true }, null, 2)}\n`,
  'utf8',
)

console.log(`正在安装 @deepseek-ai/dsh@${version}（开发用副本，依赖树较大，需要数分钟）`)
const npmArgs = ['install', `@deepseek-ai/dsh@${version}`, '--omit=dev', '--no-audit', '--no-fund']
if (process.env.DSH_NPM_REGISTRY !== undefined) npmArgs.push(`--registry=${registry}`)
execFileSync('npm', npmArgs, {
  cwd: target,
  stdio: 'inherit',
  shell: true,
})

if (!existsSync(join(packageRoot, 'lib', 'bin.js'))) {
  throw new Error(`安装后未找到 dsh 入口：${packageRoot}`)
}

// 安装锚点只在 npm 安装时需要；运行期只读 node_modules 下 dsh 自己的清单。
for (const anchor of ['package.json', 'package-lock.json']) {
  rmSync(join(target, anchor), { force: true })
}

console.log(`开发用 dsh 副本就绪：${packageRoot}`)
