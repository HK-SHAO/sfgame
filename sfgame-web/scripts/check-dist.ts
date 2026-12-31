import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { findTextField } from './vite-plugins/no-text-field.ts'

const root = join(import.meta.dirname, '../dist')
const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(join(root, f)).isFile())
const text = (name: string) => readFileSync(join(root, name), 'utf8')
for (const name of ['LICENSE', 'NOTICE']) {
  if (text(name + '.txt') !== readFileSync(join(root, '../..', name), 'utf8'))
    throw new Error('Distribution mismatch — ' + name)
}
for (const credit of [
  'bilalgursen/liquid-glass',
  'unzoid/liquid-glass',
  'Noto Serif SC',
  'Google LLC',
  'three.js authors',
]) {
  if (!text('licenses.txt').includes(credit)) throw new Error('Missing attribution — ' + credit)
}
for (const file of files) {
  if (/\.(?:html|m?js)$/i.test(file) && findTextField(text(file))) throw new Error('Text control in ' + file)
  if (/\.(?:map|ts|mbt)$/.test(file) || /(?:^|[/\\])(?:\.env|solutions)/.test(file))
    throw new Error('Unexpected file — ' + file)
}
const recording = join(root, '../assets/bgm-main.ogg')
const audio = files.filter((f) => f.endsWith('.ogg'))
if (
  audio.length !== (existsSync(recording) ? 1 : 0) ||
  (audio.length > 0 && !readFileSync(recording).equals(readFileSync(join(root, audio[0]))))
) {
  throw new Error('Unexpected or missing background recording')
}
const aac = files.filter((f) => f.endsWith('.m4a'))
const fallback = join(root, '../.cache/bgm-ios.m4a')
if (
  aac.length !== (existsSync(recording) && existsSync(fallback) ? 1 : 0) ||
  (aac.length > 0 && !readFileSync(fallback).equals(readFileSync(join(root, aac[0]))))
)
  throw new Error('Unexpected or missing AAC fallback')
const scripts = files.filter((f) => f.endsWith('.js'))
if (scripts.length !== 2 || !scripts.some((f) => f.includes('sim-worker-')))
  throw new Error('Expected one app bundle and one simulation worker')
if (files.filter((f) => f.endsWith('.wasm')).length !== 1) throw new Error('Expected one WASM binary')
if (/(?:src|href)=["'](?:\/|https?:)/i.test(text('index.html'))) throw new Error('Expected relative asset URLs')
console.log('Distribution checks passed')
