// 打包前的资源自检：确认内置 Node 运行时完整可用。
// dsh 不再随包分发，由安装器在安装时从 npm 在线获取，因此这里不检查 dsh 副本。
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const expectedNode = `v${manifest.dshLauncher.nodeVersion}`
const nodeExe = join(root, 'resources', 'runtime', 'node', 'node.exe')
const npmCli = join(root, 'resources', 'runtime', 'node', 'node_modules', 'npm', 'bin', 'npm-cli.js')
const icon = join(root, 'resources', 'icon.png')

const problems = []

function must(label, ok, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${label}${detail === '' ? '' : ` — ${detail}`}`)
  if (!ok) problems.push(label)
}

must('内置 Node 存在', existsSync(nodeExe))
must('内置 npm 存在', existsSync(npmCli))
must('图标存在', existsSync(icon))

if (existsSync(nodeExe)) {
  try {
    const v = execFileSync(nodeExe, ['--version'], { encoding: 'utf8' }).trim()
    must('内置 Node 可执行', true, v)
    must('内置 Node 版本与 package.json 一致', v === expectedNode, `期望 ${expectedNode}，实际 ${v}`)
  } catch (error) {
    must('内置 Node 可执行', false, error.message)
  }
}

if (problems.length > 0) {
  console.error(`\n资源自检未通过：${problems.join('、')}`)
  process.exit(1)
}
console.log('\n资源自检通过，可以打包。')
