import { localized } from '../core/locale.ts'
import { validateLevelJson } from './level-validate.ts'
import { compileSdf } from './sdf.ts'
import type { LevelDef, LevelJson } from './types.ts'

function requireValid(raw: unknown): LevelJson {
  const errs = validateLevelJson(raw)
  if (errs.length > 0)
    throw new Error(localized(`Invalid level\n${errs.join('\n')}`, `关卡校验失败：\n${errs.join('\n')}`))
  return raw as LevelJson
}

export function parseLevelText(text: string): LevelJson {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    throw new Error(
      localized(
        `Invalid level JSON — ${e instanceof Error ? e.message : String(e)}`,
        `关卡 JSON 解析失败：${e instanceof Error ? e.message : String(e)}`,
      ),
    )
  }
  return requireValid(raw)
}

// validated 仅供已校验过的内置关卡；外部输入必须走校验，这是安全边界
export function levelFromJson(j: LevelJson, validated = false): LevelDef {
  if (!validated) requireValid(j)
  const f = compileSdf(j.terrain.sdf)
  return {
    ...j,
    sdf: f,
    fixed: j.fixed ?? [],
    fans: j.fans ?? [],
    balloons: j.balloons ?? [],
    rings: j.rings ?? [],
    feathers: j.feathers ?? [],
    theme: j.theme ?? 'dawn',
    json: j,
  }
}
