import { afterEach, expect, test } from 'vite-plus/test'
import { resolveLocale, setLocale } from '../app/core/locale.ts'
import { levelsEn } from '../app/game/level-copy.ts'
import { CHAPTERS, LEVELS, levelSource, progressKey, resolveLevel } from '../app/game/levels.ts'
import { validateLevelJson } from '../app/game/level-validate.ts'
import { formatTime } from '../app/game/timer.ts'
import { formatBoardScore, TOY_BOARDS } from '../app/toy/rank.ts'
import { ENGAGE_LABEL } from '../app/toy/engage.ts'
import { en, zh } from '../app/ui/messages.ts'
import entries from '../app/ui/changelog.json'

afterEach(() => setLocale('zh'))

test('saved language takes priority, then the first supported browser language', () => {
  expect(resolveLocale('zh', ['en-US'])).toBe('zh')
  expect(resolveLocale('en', ['zh-Hant'])).toBe('en')
  expect(resolveLocale('stale', ['ja', 'ZH-hans', 'en'])).toBe('zh')
  expect(resolveLocale(null, ['fr', 'en-GB', 'zh'])).toBe('en')
  expect(resolveLocale(null, [])).toBe('en')
})

test('both catalogs and release notes have complete, nonempty entries', () => {
  expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
  for (const message of Object.values(en)) {
    if (typeof message !== 'string') continue
    expect(message.trim()).not.toBe('')
    expect(message).not.toMatch(/\p{Script=Han}/u)
  }
  for (const entry of entries) {
    expect(entry.en.length).toBe(entry.items.length)
    for (const line of entry.en) expect(line).toMatch(/[a-z]/i)
  }
})

test('only built-in display text changes, preserving original JSON, custom names and save keys', () => {
  expect(Object.keys(levelsEn).sort()).toEqual(LEVELS.map((l) => l.id).sort())
  const originals = LEVELS.map((l) => levelSource(l.id))
  const custom = { json: JSON.stringify({ ...LEVELS[0].json, name: '自制' }) }
  const key = progressKey(custom)
  setLocale('en')
  expect(progressKey(custom)).toBe(key)
  expect(resolveLevel(custom)?.name).toBe('自制')
  for (const chapter of CHAPTERS) {
    expect(chapter.name + chapter.motto).not.toMatch(/\p{Script=Han}/u)
    for (const l of chapter.levels) {
      expect(Boolean(l.hint)).toBe(Boolean(l.json.hint))
      for (const field of [l.name, l.tagline, l.win.title, l.win.text, l.hint ?? 'ok']) {
        expect(field).toMatch(/[a-z]/i)
        expect(field).not.toMatch(/\p{Script=Han}/u)
      }
    }
  }
  expect(LEVELS.map((l) => levelSource(l.id))).toEqual(originals)
  setLocale('zh')
  for (const level of LEVELS) expect(level.name).toBe(level.json.name)
})

test('times, boards, engagement and editor diagnostics follow the chosen language', () => {
  setLocale('en')
  expect(formatTime(9.56)).toBe('9.6 s')
  expect(formatTime(59.96)).toBe('1:00.0')
  expect(formatBoardScore('progress', 1)).toBe('1 level')
  expect(formatBoardScore('progress', 2)).toBe('2 levels')
  expect(TOY_BOARDS.map((b) => b.name + b.desc).join()).not.toMatch(/\p{Script=Han}/u)
  expect(ENGAGE_LABEL.follow).toBe('Follow')
  expect(validateLevelJson({ ...LEVELS[0].json, terrain: { sdf: 'oops()' } }).join()).toContain('Cannot parse')
  setLocale('zh')
  expect(formatTime(9.56)).toBe('9.6 秒')
  expect(ENGAGE_LABEL.follow).toBe('关注')
})
