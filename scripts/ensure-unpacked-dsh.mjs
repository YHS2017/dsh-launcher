// 本地校验 unpacked 产物时补上 dsh 副本。
//
// 安装包不再内置 dsh：正式安装时由安装器从 npm 下载到 resources/dsh-bundled。
// pack:dir 产出的 release/win-unpacked 里没有这份副本，直接启动会报“内置 dsh
// 副本不可用”。这里只在缺失时用目录联接指向开发期 resources/dsh-bundled
// （由 npm run fetch:dsh 准备），脚本退出时自动移除联接，不改动打包产物本身。
import { existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)))

/**
 * 确保 installRoot/resources/dsh-bundled 存在；返回清理函数。
 * 若已存在（例如校验真实安装目录）则什么都不做。
 */
export function ensureUnpackedDsh(installRoot) {
  const target = join(installRoot, 'resources', 'dsh-bundled')
  if (existsSync(target)) return () => {}

  const source = join(repoRoot, 'resources', 'dsh-bundled')
  if (!existsSync(join(source, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'))) {
    throw new Error('缺少开发用 dsh 副本，请先运行 npm run fetch:dsh')
  }

  mkdirSync(dirname(target), { recursive: true })
  symlinkSync(source, target, 'junction')

  let cleaned = false
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    try {
      rmSync(target, { recursive: true, force: true })
    } catch { /* 退出清理失败不覆盖主结论 */ }
  }
  process.once('exit', cleanup)
  return cleanup
}
