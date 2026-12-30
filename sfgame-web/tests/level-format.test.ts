import { expect, test } from 'vite-plus/test'
import { parseLevelText } from '../app/game/level-format.ts'
import { validateLevelJson } from '../app/game/level-validate.ts'
import { LEVEL_ERRORS, CHAPTERS, LEVELS, isUnlocked, nextLevel } from '../app/game/levels.ts'
import { compileSdf, SdfError } from '../app/game/sdf.ts'

test('SDF 表达式求值：四则/函数/x、y 变量，语法错误抛 SdfError', () => {
  expect(compileSdf('x + 2')(3, 0)).toBe(5)
  expect(compileSdf('-(x - 1)')(5, 0)).toBe(-4)
  expect(compileSdf('y - x')(3, 10)).toBe(7)
  expect(compileSdf('clamp(x, 0, 2)')(5, 0)).toBe(2)
  expect(compileSdf('smoothstep(x)')(0.5, 0)).toBe(0.5)
  expect(compileSdf('abs(x) * sqrt(4)')(3, 0)).toBe(6)
  expect(compileSdf('min(x, y)')(3, 7)).toBe(3)
  expect(compileSdf('.5')(0, 0)).toBe(0.5)
  expect(compileSdf('1e3')(0, 0)).toBe(1000)
  expect(compileSdf('2.5e-1')(0, 0)).toBe(0.25)
  expect(() => compileSdf('x ^ 2')).toThrow(SdfError)
  expect(() => compileSdf('x % 2')).toThrow(SdfError)
  expect(() => compileSdf('x +')).toThrow(SdfError)
  expect(() => compileSdf('foo(x)')).toThrow(SdfError)
  expect(() => compileSdf('(x + 1')).toThrow(SdfError)
})

test('SDF 原语：精确距离场（flat/circle/box/capsule）与光滑并/交（smin/smax）', () => {
  expect(compileSdf('flat(40)')(3, 38)).toBe(2)
  expect(compileSdf('circle(20, 30, 5)')(20, 38)).toBe(3)
  expect(compileSdf('circle(20, 30, 5)')(20, 30)).toBe(-5)
  expect(compileSdf('box(10, 20, 3, 4)')(10, 27)).toBe(3)
  expect(compileSdf('box(10, 20, 3, 4)')(10, 20)).toBe(-3)
  expect(compileSdf('capsule(0, 10, 10, 10, 2)')(5, 14)).toBe(2)
  expect(compileSdf('smin(flat(40), circle(20, 30, 5), 0.0001)')(20, 32)).toBeCloseTo(-3, 3)
  expect(compileSdf('smax(flat(40), -circle(20, 42, 5), 0.0001)')(20, 42)).toBeCloseTo(5, 3)
  expect(() => compileSdf('circle(0, 0, 0)')(0, 0)).toThrow(SdfError)
  expect(() => compileSdf('box(0, 0, 1, 0)')(0, 0)).toThrow(SdfError)
  expect(() => compileSdf('capsule(0, 0, 1, 1, -1)')(0, 0)).toThrow(SdfError)
  expect(() => compileSdf('smin(flat(40), flat(30), 0)')(0, 0)).toThrow(SdfError)
})

test('地形原子：smoothstep 三参 GLSL 兼容，bump/gauss 山丘', () => {
  const ss = (e0: number, e1: number, x: number) => compileSdf(`smoothstep(${e0}, ${e1}, x)`)(x, 0)
  expect(ss(0, 1, 0.5)).toBe(0.5)
  expect(ss(0, 1, 0)).toBe(0)
  expect(ss(0, 1, 1)).toBe(1)
  expect(ss(0, 1, -2)).toBe(0)
  expect(ss(0, 1, 3)).toBe(1)
  expect(ss(0, 2, 1)).toBe(0.5)
  expect(() => ss(1, 1, 0.5)).toThrow(SdfError)
  expect(() => ss(2, 1, 0.5)).toThrow(SdfError)
  expect(() => compileSdf('smoothstep(x, 2)')(0, 0)).toThrow(SdfError)
  expect(compileSdf('smoothstep(x)')(0.5, 0)).toBe(0.5)
  expect(compileSdf('ss(x)')(0.5, 0)).toBe(compileSdf('smoothstep(x)')(0.5, 0))
  expect(compileSdf('ss(0, 2, x)')(1, 0)).toBe(compileSdf('smoothstep(0, 2, x)')(1, 0))
  const b = compileSdf('bump(20, 5, 12)')
  expect(b(20, 0)).toBe(12)
  expect(b(15, 0)).toBe(0)
  expect(b(25, 0)).toBe(0)
  expect(b(17.5, 0)).toBe(6)
  expect(b(22.5, 0)).toBe(6)
  const g = compileSdf('gauss(30, 4, 10)')
  expect(g(30, 0)).toBe(10)
  expect(g(34, 0)).toBeCloseTo(10 * Math.exp(-1))
  expect(g(42, 0)).toBeCloseTo(0)
  expect(() => compileSdf('bump(20, 0, 5)')(0, 0)).toThrow(/w/)
  expect(() => compileSdf('gauss(20, -1, 5)')(0, 0)).toThrow(/w/)
  expect(() => compileSdf('bump(20)')(0, 0)).toThrow(SdfError)
  expect(() => compileSdf('gauss(20, 5)')(0, 0)).toThrow(SdfError)
})

test('JSON 解析 + 校验：非法关卡被可读错误拒绝', () => {
  expect(() => parseLevelText('{"id":"bad id"}')).toThrow(/slug/)
  expect(
    parseLevelText(
      '{"$schema":"https://sf.game.shao.fun/level.schema-999.json","id":"lv-1","name":"t","tagline":"t","win":{"title":"t","text":"t"},"world":{"w":76,"h":56,"cell":0.75},"terrain":{"sdf":"40 - y"},"budget":{"hot":1,"cold":0},"spawn":{"x":0},"goals":[{"x":40,"r":5}]}',
    ),
  ).toMatchObject({ id: 'lv-1' })
  const json = (o: object) => JSON.stringify(o)
  expect(() =>
    parseLevelText(
      json({
        id: 'lv-1',
        name: 't',
        tagline: 't',
        win: { title: 't', text: 't' },
        world: { w: 76, h: 56, cell: 0.75 },
        terrain: { sdf: '40 - y +' },
        budget: { hot: 1, cold: 0 },
        spawn: { x: 0 },
        goals: [{ x: 40, r: 5 }],
      }),
    ),
  ).toThrow(/语法错误/)
  expect(() =>
    parseLevelText(
      json({
        id: 'lv-1',
        name: 't',
        tagline: 't',
        win: { title: 't', text: 't' },
        terrain: { sdf: '40 - y' },
        spawn: { x: 0 },
        goals: [{ x: 40, r: 5 }],
      }),
    ),
  ).toThrow(/world/)
  expect(() =>
    parseLevelText(
      json({
        id: 'lv-1',
        name: 't',
        tagline: 't',
        win: { title: 't', text: 't' },
        world: { w: 76, h: 56, cell: 0.75 },
        terrain: { sdf: '40 - y' },
        budget: { hot: 1, cold: 0 },
        spawn: { x: 0 },
        goals: [{ x: 40, r: 0 }],
      }),
    ),
  ).toThrow(/goals/)
  expect(() =>
    parseLevelText(
      json({
        id: 'lv-1',
        name: 't',
        tagline: 't',
        win: { title: 't', text: 't' },
        world: { w: 76, h: 56, cell: 0.75 },
        terrain: { sdf: '999 - y' },
        budget: { hot: 1, cold: 0 },
        spawn: { x: 0 },
        goals: [{ x: 40, r: 5 }],
      }),
    ),
  ).not.toThrow()
  expect(() =>
    parseLevelText(
      json({
        id: 'lv-1',
        name: 't',
        tagline: 't',
        win: { title: 't', text: 't' },
        world: { w: 76, h: 56, cell: 0.75 },
        terrain: { sdf: '-y' },
        budget: { hot: 1, cold: 0 },
        spawn: { x: 0 },
        goals: [{ x: 40, r: 5 }],
      }),
    ),
  ).toThrow(/全为实体/)
})

test('仓库关卡全部合法，协议一致且可往返序列化', () => {
  expect(LEVEL_ERRORS).toEqual([])
  for (const l of LEVELS) {
    expect(validateLevelJson(l.json)).toEqual([])
    expect(parseLevelText(JSON.stringify(l.json))).toEqual(l.json)
  }
})

test('篇章：六篇各五关，篇内主题一致，无重复关卡', () => {
  expect(CHAPTERS.map((c) => c.levels.length)).toEqual([5, 5, 5, 5, 5, 5])
  for (const c of CHAPTERS) expect(new Set(c.levels.map((l) => l.theme))).toEqual(new Set([c.theme]))
  expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length)
  expect(new Set(LEVELS.map((l) => l.json.terrain.sdf)).size).toBe(LEVELS.length)
})

test('解锁语义：每篇首关恒开；其余 = 上一关或本关有记录，跨篇独立', () => {
  const [first, second] = CHAPTERS
  const ids = first.levels.map((l) => l.id)
  const open = (id: string, ...done: string[]) => isUnlocked(id, (d) => done.includes(d))
  expect(open(ids[0])).toBe(true)
  expect(open(second.levels[0].id)).toBe(true)
  expect(open(ids[1])).toBe(false)
  expect(open(ids[1], ids[0])).toBe(true)
  expect(open(ids[2], ids[0])).toBe(false)
  expect(open(ids[2], ids[2])).toBe(true)
  expect(open('not-a-level')).toBe(false)
})

test('下一关导航：篇内顺延，篇尾跨入下一篇首关，最后一关无下一关', () => {
  const [first, second] = CHAPTERS
  expect(nextLevel(first.levels[0].id)).toBe(first.levels[1].id)
  expect(nextLevel(first.levels.at(-1)!.id)).toBe(second.levels[0].id)
  expect(nextLevel(LEVELS.at(-1)!.id)).toBeUndefined()
  expect(nextLevel('not-a-level')).toBeUndefined()
})

test('新原子校验：fixed/fans 合法放行、非法被拒', () => {
  const json = (o: object) => JSON.stringify(o)
  const base = {
    id: 'lv-20',
    name: 't',
    tagline: 't',
    win: { title: 't', text: 't' },
    world: { w: 76, h: 56, cell: 0.75 },
    terrain: { sdf: '40 - y' },
    budget: { hot: 1, cold: 0 },
    spawn: { x: 0 },
    goals: [{ x: 40, r: 5 }],
  }
  const ok = (extra: object) => expect(validateLevelJson(parseLevelText(json({ ...base, ...extra })))).toEqual([])
  ok({ fixed: [{ x: 10, y: 20, kind: 'hot' }] })
  ok({ fixed: [{ x: 10, y: 20, kind: 'cold', power: 1.5 }] })
  ok({ fans: [{ x: 10, y: 20, dir: 0, power: 2, swing: 0.5, period: 6 }] })
  const j = parseLevelText(json(base)) as unknown as Record<string, unknown>
  const bad = (mut: (x: Record<string, unknown>) => void, re: RegExp) => {
    const clone = structuredClone(j)
    mut(clone)
    expect(validateLevelJson(clone).join('；')).toMatch(re)
  }
  bad((x) => (x.fixed = [{ x: 10, y: 20, kind: 'warm' }]), /fixed/)
  bad((x) => (x.fixed = [{ x: -1, y: 20, kind: 'hot' }]), /fixed/)
  bad((x) => (x.fixed = [{ x: 10, y: 20, kind: 'hot', power: 0 }]), /power/)
  bad((x) => (x.fixed = [{ x: 10, y: 20, kind: 'hot', power: -2 }]), /power/)
  bad((x) => (x.fixed = [{ x: 10, y: 20, kind: 'hot', power: 'x' }]), /power/)
  bad((x) => (x.fans = [{ x: 10, y: 20, dir: 0, power: 0 }]), /fans/)
  bad((x) => (x.fans = [{ x: 10, y: 20, dir: 0, power: 2, swing: 4 }]), /swing/)
  bad((x) => (x.fans = [{ x: 10, y: 20, dir: 0, power: 2, period: -1 }]), /period/)
})

test('ambient.temp 校验：[-10, 10] 内放行，越界/非数值被拒', () => {
  const json = (o: object) => JSON.stringify(o)
  const base = {
    id: 'lv-21',
    name: 't',
    tagline: 't',
    win: { title: 't', text: 't' },
    world: { w: 76, h: 56, cell: 0.75 },
    terrain: { sdf: '40 - y' },
    budget: { hot: 1, cold: 0 },
    spawn: { x: 0 },
    goals: [{ x: 40, r: 5 }],
  }
  const ok = (extra: object) => expect(validateLevelJson(parseLevelText(json({ ...base, ...extra })))).toEqual([])
  ok({ ambient: { x: 1, y: 0, temp: 0.5 } })
  ok({ ambient: { x: 1, y: 0, temp: -1 } })
  ok({ ambient: { x: 1, y: 0, temp: 10 } })
  ok({ ambient: { x: 1, y: 0, temp: -10 } })
  ok({ ambient: { x: 1, y: 0 } })
  const j = parseLevelText(json(base)) as unknown as Record<string, unknown>
  const bad = (mut: (x: Record<string, unknown>) => void, re: RegExp) => {
    const clone = structuredClone(j)
    mut(clone)
    expect(validateLevelJson(clone).join('；')).toMatch(re)
  }
  bad((x) => (x.ambient = { x: 1, y: 0, temp: 10.5 }), /temp/)
  bad((x) => (x.ambient = { x: 1, y: 0, temp: -11 }), /temp/)
  bad((x) => (x.ambient = { x: 1, y: 0, temp: 'hot' }), /temp/)
})

test('顶层未知字段拒绝、错误带精确路径与实值', () => {
  const json = (o: object) => JSON.stringify(o)
  const base = {
    id: 'lv-22',
    name: 't',
    tagline: 't',
    win: { title: 't', text: 't' },
    world: { w: 76, h: 56, cell: 0.75 },
    terrain: { sdf: '40 - y' },
    budget: { hot: 1, cold: 0 },
    spawn: { x: 0 },
    goals: [{ x: 40, r: 5 }],
  }
  const j = parseLevelText(json(base)) as unknown as Record<string, unknown>
  expect(validateLevelJson(j)).toEqual([])
  const clone = structuredClone(j)
  clone.budet = 3
  expect(validateLevelJson(clone).join('\n')).toMatch(/未知字段 "budet"/)
  const bad = (mut: (x: Record<string, unknown>) => void) => {
    const c = structuredClone(j)
    mut(c)
    return validateLevelJson(c).join('\n')
  }
  expect(bad((x) => (((x.goals as object[])[0] as Record<string, unknown>).r = 20))).toMatch(
    /goals\[0\]\.r = 20，需 ≤ 15/,
  )
  expect(bad((x) => (((x.goals as object[])[0] as Record<string, unknown>).x = 99))).toMatch(
    /goals\[0\]\.x = 99，需 ≤ 76/,
  )
  const broken = structuredClone(j)
  broken.world = { w: -1, h: 56, cell: 0.75 }
  const errs = validateLevelJson(broken).join('\n')
  expect(errs).toMatch(/world\.w = -1，需 > 0/)
  expect(errs).not.toMatch(/goals\[/)
})

test('网格越界 world 短路：报错即止，不做攻击者控制规模的逐点采样（R3-01 回归守护）', () => {
  const j = {
    id: 'cr-short',
    name: 't',
    tagline: 't',
    win: { title: 't', text: 't' },
    world: { w: 100_000, h: 100_000, cell: 0.75 },
    terrain: { sdf: '40 - y' },
    budget: { hot: 1, cold: 0 },
    spawn: { x: 0 },
    goals: [{ x: 40, r: 5 }],
  }
  const errs = validateLevelJson(j)
  expect(errs.length).toBe(1)
  expect(errs[0]).toMatch(/流体网格/)
  expect(errs.join('')).not.toMatch(/无实体|全为实体/)
})

test('SDF 发散（NaN 带）在烘焙级被拒：不落检查漏洞、不产出 NaN 场（R2-01 回归守护）', () => {
  const j = {
    id: 'cr-nan',
    name: 't',
    tagline: 't',
    win: { title: 't', text: 't' },
    world: { w: 40, h: 20, cell: 1 },
    terrain: { sdf: 'max(8 - y, 0 - sqrt((y+3.45)*(y+3.65)))' },
    budget: { hot: 1, cold: 0 },
    spawn: { x: 0 },
    goals: [{ x: 20, r: 2 }],
  }
  const errs = validateLevelJson(j)
  expect(errs.length).toBe(1)
  expect(errs[0]).toMatch(/求值错误.*发散/)
})
