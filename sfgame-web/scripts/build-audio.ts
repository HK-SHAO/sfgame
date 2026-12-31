import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const source = join(import.meta.dirname, '../assets/bgm-main.ogg')
const cache = join(import.meta.dirname, '../.cache')
const fallback = join(cache, 'bgm-ios.m4a')
// 兼容不支持 Ogg/Opus 的 WebView。派生录音只进入完整游戏，不写入源码归档。
rmSync(fallback, { force: true })
if (existsSync(source)) {
  mkdirSync(cache, { recursive: true })
  const result = spawnSync(
    'ffmpeg',
    [
      '-nostdin',
      '-loglevel',
      'error',
      '-i',
      source,
      '-map',
      '0:a:0',
      '-map_metadata',
      '-1',
      '-c:a',
      'aac',
      '-b:a',
      '64k',
      '-movflags',
      '+faststart',
      fallback,
    ],
    { encoding: 'utf8' },
  )
  if (result.status !== 0) {
    rmSync(fallback, { force: true })
    if ((result.error as NodeJS.ErrnoException | undefined)?.code !== 'ENOENT')
      throw new Error(result.stderr || 'Audio conversion failed')
    console.warn('[audio] FFmpeg unavailable. Only the original Ogg track will be included.')
  }
}
