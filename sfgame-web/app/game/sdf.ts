import { localized } from '../core/locale.ts'
// 地形 SDF 表达式求值：到地表的有符号距离，> 0 空气、< 0 实体，y 向下。
// 结果喂给流体掩码，须跨引擎逐位一致：不用 Math.hypot（V8 与 JSC 末位不同），
// sin/cos/exp 的 1 ulp 分歧由 f32 存储抹平
import { cellAnchor } from '../sim/terrain.ts'

type Node =
  | { k: 'num'; v: number }
  | { k: 'var'; name: 'x' | 'y' }
  | { k: 'neg'; a: Node }
  | { k: 'bin'; op: string; a: Node; b: Node }
  | { k: 'call'; fn: string; args: Node[] }

export class SdfError extends Error {}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const hypot2 = (a: number, b: number) => Math.sqrt(a * a + b * b)

const smoothstepCurve = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}

// 1 参 = smoothstep(t)；3 参 = GLSL smoothstep(e0,e1,x)（GLSL 规定 e0≥e1 未定义，这里拒绝）；ss 为常用别名
const smoothstepFn = (args: number[]) => {
  if (args.length === 1) return smoothstepCurve(args[0])
  if (args.length === 3) {
    const [e0, e1, x] = args
    if (e0 >= e1)
      throw new SdfError(localized('smoothstep(e0,e1,x) requires e0 < e1', 'smoothstep(e0,e1,x) 要求 e0 < e1'))
    return smoothstepCurve((x - e0) / (e1 - e0))
  }
  throw new SdfError(
    localized(
      'smoothstep expects smoothstep(t) or smoothstep(e0,e1,x)',
      'smoothstep 需 1 参 smoothstep(t) 或 3 参 smoothstep(e0,e1,x)',
    ),
  )
}

const FUNCS: Record<string, (args: number[], x: number, y: number) => number> = {
  // 签名统一 (实参, x, y)：剖面类用 x，SDF 原语用 (x, y)
  abs: ([v]) => Math.abs(v),
  min: ([a, b]) => Math.min(a, b),
  max: ([a, b]) => Math.max(a, b),
  clamp: ([v, lo, hi]) => Math.min(hi, Math.max(lo, v)),
  smoothstep: smoothstepFn,
  ss: smoothstepFn,
  bump: (args, x) => {
    const [c, w, h] = args
    if (w <= 0) throw new SdfError(localized('bump half-width w must be > 0', 'bump 半宽 w 必须 > 0'))
    return h * smoothstepCurve((x - (c - w)) / w) * smoothstepCurve((c + w - x) / w)
  },
  gauss: (args, x) => {
    const [c, w, h] = args
    if (w <= 0) throw new SdfError(localized('gauss width w must be > 0', 'gauss 宽度 w 必须 > 0'))
    const t = (x - c) / w
    return h * Math.exp(-t * t)
  },
  sin: ([v]) => Math.sin(v),
  cos: ([v]) => Math.cos(v),
  sqrt: ([v]) => Math.sqrt(v),
  flat: (args, _x, y) => {
    return args[0] - y
  },
  circle: (args, x, y) => {
    if (args[2] <= 0) throw new SdfError(localized('circle radius must be > 0', 'circle 半径必须 > 0'))
    return hypot2(x - args[0], y - args[1]) - args[2]
  },
  box: (args, x, y) => {
    if (args.length !== 4 && args.length !== 5)
      throw new SdfError(localized('box(cx,cy,hw,hh[,r]) expects 4–5 arguments', 'box(cx,cy,hw,hh[,r]) 需 4-5 参'))
    const [cx, cy, hw, hh] = args
    const r = args.length === 5 ? args[4] : 0
    if (hw <= 0 || hh <= 0)
      throw new SdfError(localized('box half-width and half-height must be > 0', 'box 半宽/半高必须 > 0'))
    const qx = Math.abs(x - cx) - (hw - r)
    const qy = Math.abs(y - cy) - (hh - r)
    return hypot2(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
  },
  capsule: (args, x, y) => {
    if (args[4] <= 0) throw new SdfError(localized('capsule radius must be > 0', 'capsule 半径必须 > 0'))
    const px = x - args[0]
    const py = y - args[1]
    const bx = args[2] - args[0]
    const by = args[3] - args[1]
    const denom = bx * bx + by * by
    const t = denom > 0 ? clamp01((px * bx + py * by) / denom) : 0
    return hypot2(px - bx * t, py - by * t) - args[4]
  },
  // 光滑并 / 交，k 为过渡带宽；挖洞 = smax(a, −b, k)
  smin: (args) => {
    if (args[2] <= 0) throw new SdfError(localized('smin band width k must be > 0', 'smin 带宽 k 必须 > 0'))
    const [a, b, k] = args
    const h = clamp01(0.5 + (0.5 * (b - a)) / k)
    return b + (a - b) * h - k * h * (1 - h)
  },
  smax: (args) => {
    if (args[2] <= 0) throw new SdfError(localized('smax band width k must be > 0', 'smax 带宽 k 必须 > 0'))
    const [a, b, k] = args
    const h = clamp01(0.5 - (0.5 * (b - a)) / k)
    return b + (a - b) * h + k * h * (1 - h)
  },
}

class Parser {
  private src: string
  private i = 0

  constructor(src: string) {
    this.src = src
  }

  parse(): Node {
    const n = this.expr()
    this.skipWs()
    if (this.i < this.src.length)
      throw new SdfError(
        localized(
          `Unexpected character "${this.src[this.i]}" at position ${this.i}`,
          `意外的字符 "${this.src[this.i]}"（位置 ${this.i}）`,
        ),
      )
    return n
  }

  private expr(): Node {
    let a = this.term()
    for (;;) {
      const op = this.peekOp(['+', '-'])
      if (!op) return a
      this.i++
      a = { k: 'bin', op, a, b: this.term() }
    }
  }

  private term(): Node {
    let a = this.unary()
    for (;;) {
      const op = this.peekOp(['*', '/'])
      if (!op) return a
      this.i++
      a = { k: 'bin', op, a, b: this.unary() }
    }
  }

  private unary(): Node {
    this.skipWs()
    const c = this.src[this.i]
    if (c === '-' || c === '+') {
      this.i++
      const a = this.unary()
      return c === '-' ? { k: 'neg', a } : a
    }
    return this.primary()
  }

  private primary(): Node {
    this.skipWs()
    const c = this.src[this.i]
    if (c === '(') return this.paren()
    if (/[0-9.]/.test(c ?? '')) return this.number()
    const word = this.word()
    if (word === 'x') return { k: 'var', name: 'x' }
    if (word === 'y') return { k: 'var', name: 'y' }
    if (word === 'PI') return { k: 'num', v: Math.PI }
    if (word === 'E') return { k: 'num', v: Math.E }
    if (word && Object.hasOwn(FUNCS, word)) return this.call(word)
    throw new SdfError(
      localized(
        `Cannot parse "${word || (c ?? '')}" at position ${this.i}`,
        `无法解析 "${word || (c ?? '')}"（位置 ${this.i}）`,
      ),
    )
  }

  private paren(): Node {
    this.i++
    const n = this.expr()
    this.skipWs()
    if (this.src[this.i] !== ')') throw new SdfError(localized('Missing closing parenthesis', '缺少右括号'))
    this.i++
    return n
  }

  private call(word: string): Node {
    this.skipWs()
    if (this.src[this.i] !== '(')
      throw new SdfError(localized(`function ${word} needs parentheses`, `函数 ${word} 需要括号`))
    this.i++
    const args: Node[] = []
    if (this.src[this.i] !== ')') {
      for (;;) {
        args.push(this.expr())
        this.skipWs()
        if (this.src[this.i] === ',') {
          this.i++
          continue
        }
        break
      }
    }
    if (this.src[this.i] !== ')')
      throw new SdfError(localized(`function ${word} missing closing parenthesis`, `函数 ${word} 缺少右括号`))
    this.i++
    return { k: 'call', fn: word, args }
  }

  private number(): Node {
    const m = /^[0-9]*\.?[0-9]+([eE][+-]?[0-9]+)?/.exec(this.src.slice(this.i))
    if (!m) throw new SdfError(localized(`Invalid number at position ${this.i}`, `无效数字（位置 ${this.i}）`))
    this.i += m[0].length
    return { k: 'num', v: Number(m[0]) }
  }

  private word(): string {
    this.skipWs()
    const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(this.src.slice(this.i))
    if (!m) return ''
    this.i += m[0].length
    return m[0]
  }

  private peekOp(ops: string[]): string | null {
    this.skipWs()
    const c = this.src[this.i]
    return ops.includes(c) ? c : null
  }

  private skipWs() {
    while (/\s/.test(this.src[this.i] ?? '')) this.i++
  }
}

const FIXED_ARITY: Record<string, number> = {
  abs: 1,
  min: 2,
  max: 2,
  clamp: 3,
  bump: 3,
  gauss: 3,
  sin: 1,
  cos: 1,
  sqrt: 1,
  flat: 1,
  circle: 3,
  capsule: 5,
  smin: 3,
  smax: 3,
}

type Compiled = (x: number, y: number) => number

// 实参缓冲按调用节点独享，嵌套调用互不覆盖
function compileNode(n: Node): Compiled {
  switch (n.k) {
    case 'num': {
      const v = n.v
      return () => v
    }
    case 'var':
      return n.name === 'x' ? (x) => x : (_x, y) => y
    case 'neg': {
      const a = compileNode(n.a)
      return (x, y) => -a(x, y)
    }
    case 'bin': {
      const a = compileNode(n.a)
      const b = compileNode(n.b)
      switch (n.op) {
        case '+':
          return (x, y) => a(x, y) + b(x, y)
        case '-':
          return (x, y) => a(x, y) - b(x, y)
        case '*':
          return (x, y) => a(x, y) * b(x, y)
        case '/':
          return (x, y) => a(x, y) / b(x, y)
      }
      throw new SdfError(localized(`Unknown operator ${n.op}`, `未知运算符 ${n.op}`))
    }
    case 'call': {
      const f = FUNCS[n.fn]
      if (!Object.hasOwn(FUNCS, n.fn)) throw new SdfError(localized(`Unknown function ${n.fn}`, `未知函数 ${n.fn}`))
      const arity = FIXED_ARITY[n.fn]
      if (arity !== undefined && n.args.length !== arity)
        throw new SdfError(localized(`${n.fn} expects ${arity} arguments`, `${n.fn} 需 ${arity} 参`))
      const args = n.args.map(compileNode)
      const scratch = args.map(() => 0)
      return (x, y) => {
        for (let i = 0; i < args.length; i++) scratch[i] = args[i](x, y)
        return f(scratch, x, y)
      }
    }
  }
}

export function compileSdf(src: string): (x: number, y: number) => number {
  return compileNode(new Parser(src).parse())
}

export function bakeSdf(
  src: string,
  nx: number,
  ny: number,
  origin: number,
  cell: number,
  compiled?: (x: number, y: number) => number,
): Float32Array {
  const f = compiled ?? compileSdf(src)
  const out = new Float32Array(nx * ny)
  for (let j = 0; j < ny; j++) {
    const wy = cellAnchor(j, origin, cell)
    const row = j * nx
    for (let i = 0; i < nx; i++) {
      const v = Math.fround(f(cellAnchor(i, origin, cell), wy))
      // NaN 会被掩码当作空气、被距离比较当作抵达，单点即拒
      if (!Number.isFinite(v))
        throw new SdfError(
          localized(
            `Non-finite SDF at (${cellAnchor(i, origin, cell)}, ${wy})`,
            `SDF 在 (${cellAnchor(i, origin, cell)}, ${wy}) 处发散`,
          ),
        )
      out[i + row] = v
    }
  }
  return out
}
