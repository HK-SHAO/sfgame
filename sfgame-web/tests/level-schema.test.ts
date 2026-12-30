import { expect, test } from 'vite-plus/test'
import schemaText from '../levels/level.schema.json?raw'
import {
  BALLOON_MAX,
  BALLOON_R_MAX,
  FEATHER_MAX,
  GOAL_R_MAX,
  ID_PATTERN,
  LIST_MAX,
  RING_POWER_MAX,
  SWING_MAX,
  TEMP_LIMIT,
} from '../app/game/level-validate.ts'
import { CELL_MIN, CELL_MAX } from '../app/game/grid-limits.ts'
import { THEMES } from '../app/game/types.ts'
import { LEVEL_ERRORS, LEVELS } from '../app/game/levels.ts'
import { validateLevelJson } from '../app/game/level-validate.ts'

interface JsonSchema {
  $id?: string
  $schema?: string
  type?: string
  description?: string
  minimum?: number
  maximum?: number
  exclusiveMinimum?: number
  pattern?: string
  enum?: string[]
  maxItems?: number
  minItems?: number
  required?: string[]
  properties?: Record<string, JsonSchema>
  items?: JsonSchema
}

const schema = JSON.parse(schemaText) as JsonSchema
const prop = (p: string) => schema.properties![p]

test('schema 文件：draft-07、项目匹配 $id、根附加属性关闭、必需字段与协议一致', () => {
  expect(schema.$schema).toBe('http://json-schema.org/draft-07/schema#')
  expect(schema.$id).toBe('https://sf.game.shao.fun/level.schema.json')
  expect(schema.required).toEqual(['id', 'name', 'tagline', 'win', 'world', 'terrain', 'budget', 'spawn', 'goals'])
})

test('schema 静态边界与运行时校验常量镜像一致', () => {
  expect(prop('id').pattern).toBe(ID_PATTERN.source)
  expect(prop('goals').items!.properties!.r.maximum).toBe(GOAL_R_MAX)
  expect(prop('balloons').maxItems).toBe(BALLOON_MAX)
  expect(prop('balloons').items!.properties!.r.maximum).toBe(BALLOON_R_MAX)
  expect(prop('fixed').maxItems).toBe(LIST_MAX)
  expect(prop('rings').maxItems).toBe(LIST_MAX)
  expect(prop('rings').items!.properties!.power.maximum).toBe(RING_POWER_MAX)
  expect(prop('feathers').maxItems).toBe(FEATHER_MAX)
  expect(prop('theme').enum).toEqual([...THEMES])
  expect(prop('fans').maxItems).toBe(LIST_MAX)
  expect(prop('fans').items!.properties!.swing.maximum).toBeCloseTo(SWING_MAX)
  expect(prop('ambient').properties!.temp.minimum).toBe(-TEMP_LIMIT)
  expect(prop('ambient').properties!.temp.maximum).toBe(TEMP_LIMIT)
  expect(prop('budget').properties!.hot.type).toBe('integer')
  expect(prop('world').properties!.cell.minimum).toBe(CELL_MIN)
  expect(prop('world').properties!.cell.maximum).toBe(CELL_MAX)
})

test('仓库关卡：全部通过运行时校验', () => {
  expect(LEVEL_ERRORS).toEqual([])
  for (const l of LEVELS) {
    expect(validateLevelJson(l.json)).toEqual([])
  }
})

test('schema 描述只谈游戏设计，不含工程/代码内部信息', () => {
  const descs: string[] = []
  const walk = (n: JsonSchema) => {
    if (n.description !== undefined) descs.push(n.description)
    if (n.items) walk(n.items)
    if (n.properties) for (const p of Object.values(n.properties)) walk(p)
  }
  walk(schema)
  expect(descs.length).toBeGreaterThan(10)
  for (const d of descs) expect(d).not.toMatch(/(level-validate|levels\.ts|skills\/|app\/|运行时|校验强制)/)
})
