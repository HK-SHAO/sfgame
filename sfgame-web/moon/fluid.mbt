// f32 存储、f64 中间量：流场混沌，任何一步降为 f32 都会指数放大差异。
// 红黑相位内单元格互不依赖，故索引表与 f64x2 SIMD 同标量逐位等价

///|

///|
let u : FixedArray[Float] = FixedArray::make(grid_max_cells, 0.0)

///|
let v : FixedArray[Float] = FixedArray::make(grid_max_cells, 0.0)

///|
let t : FixedArray[Float] = FixedArray::make(grid_max_cells, 0.0)

///|
let solid : FixedArray[Byte] = FixedArray::make(grid_max_cells, b'\x00')

///|
let u0 : FixedArray[Float] = FixedArray::make(grid_max_cells, 0.0)

///|
let v0 : FixedArray[Float] = FixedArray::make(grid_max_cells, 0.0)

///|
let t0 : FixedArray[Float] = FixedArray::make(grid_max_cells, 0.0)

///|
let forward_u : FixedArray[Float] = FixedArray::make(grid_max_cells, 0.0)

///|
let forward_v : FixedArray[Float] = FixedArray::make(grid_max_cells, 0.0)

///|
let forward_t : FixedArray[Float] = FixedArray::make(grid_max_cells, 0.0)

///|
let p : FixedArray[Float] = FixedArray::make(grid_max_cells, 0.0)
// 散度 × h²（f64）：project_div 直接产出，GS 消费（不存 f32 中间量，少一趟扫描）

///|
let div_h2 : FixedArray[Double] = FixedArray::make(grid_max_cells, 0.0)
// 环境风的位流基场：远场单位水平风的贴地绕流，烘焙一次，采样时按强度叠加

///|
let fx_u : FixedArray[Float] = FixedArray::make(grid_max_cells, 0.0)

///|
let fx_v : FixedArray[Float] = FixedArray::make(grid_max_cells, 0.0)
// 只迭代空气格；bulk = 四邻全为空气，走免检查快路径

///|
let air_list : FixedArray[Int] = FixedArray::make(grid_max_cells, 0)

///|
let air_i : FixedArray[Int] = FixedArray::make(grid_max_cells, 0)

///|
let air_j : FixedArray[Int] = FixedArray::make(grid_max_cells, 0)

///|
let air_even : FixedArray[Int] = FixedArray::make(grid_max_cells, 0)

///|
let air_odd : FixedArray[Int] = FixedArray::make(grid_max_cells, 0)

///|
let bulk : FixedArray[Byte] = FixedArray::make(grid_max_cells, b'\x00')

///|
let solid_list : FixedArray[Int] = FixedArray::make(grid_max_cells, 0)

///|
priv struct Params {
  mut nx : Int
  mut ny : Int
  mut cell : Double
  mut buoyancy : Double
  mut t_max : Double
  mut source_radius : Double
  mut vel_damping : Double
  mut t_damping : Double
  mut iterations : Int
  mut margin_cells : Int
  mut ox : Int
  mut oy : Int
  mut sponge_vel_in : Double
  mut sponge_vel_out : Double
  mut sponge_t_out : Double
  mut ambient_x : Double
  mut ambient_y : Double
  mut ambient_t : Double
  mut out_vx : Double
  mut out_vy : Double
  mut solid_count : Int
  mut air_count : Int
  mut air_even_count : Int
  mut air_odd_count : Int
}

///|
let pm : Params = Params::{
  nx: 0,
  ny: 0,
  cell: 0.0,
  buoyancy: 0.0,
  t_max: 0.0,
  source_radius: 0.0,
  vel_damping: 0.0,
  t_damping: 0.0,
  iterations: 0,
  margin_cells: 0,
  ox: 0,
  oy: 0,
  sponge_vel_in: 0.0,
  sponge_vel_out: 0.0,
  sponge_t_out: 0.0,
  ambient_x: 0.0,
  ambient_y: 0.0,
  ambient_t: 0.0,
  out_vx: 0.0,
  out_vy: 0.0,
  solid_count: 0,
  air_count: 0,
  air_even_count: 0,
  air_odd_count: 0,
}

// MoonBit 保留无参 fn init 作包初始化，故本地名 fluid_init

///|
/// Initialize the fluid grid (dimensions, cell size, tuning, margin) and reset all state.
/// Returns 0 on success, 1 on invalid parameters.
#export_name("init")
pub fn fluid_init(
  nx_ : Int,
  ny_ : Int,
  cell_ : Double,
  buoyancy_ : Double,
  t_max_ : Double,
  source_radius_ : Double,
  vel_damping_ : Double,
  t_damping_ : Double,
  iterations_ : Int,
  margin_cells_ : Int,
) -> Int {
  // cell 非正会除零产生 NaN，margin 超界会越界写
  guard nx_ >= 3 &&
    ny_ >= 3 &&
    nx_ <= grid_max_nx &&
    ny_ <= grid_max_ny &&
    cell_ > 0.0 &&
    margin_cells_ >= 0 &&
    margin_cells_ <= nx_ - 2 else {
    1
  }
  pm.nx = nx_
  pm.ny = ny_
  pm.cell = cell_
  pm.buoyancy = buoyancy_
  pm.t_max = t_max_
  pm.source_radius = source_radius_
  pm.vel_damping = vel_damping_
  pm.t_damping = t_damping_
  pm.iterations = iterations_
  pm.margin_cells = margin_cells_
  pm.ox = margin_cells_
  pm.oy = margin_cells_
  pm.sponge_vel_in = 0.999
  pm.sponge_vel_out = 0.97
  pm.sponge_t_out = 0.94
  pm.ambient_x = 0.0
  pm.ambient_y = 0.0
  pm.ambient_t = 0.0
  // 须与全新实例等价：前推只在空气格写，回推采样却会读固体格，旧关残留会污染新关
  clear()
  let fbytes = nx_ * ny_ * 4
  mem_fill(addr_of_f32(u0), 0, fbytes)
  mem_fill(addr_of_f32(v0), 0, fbytes)
  mem_fill(addr_of_f32(t0), 0, fbytes)
  mem_fill(addr_of_f32(forward_u), 0, fbytes)
  mem_fill(addr_of_f32(forward_v), 0, fbytes)
  mem_fill(addr_of_f32(forward_t), 0, fbytes)
  mem_fill(addr_of_f64(div_h2), 0, nx_ * ny_ * 8)
  mem_fill(addr_of_u8(solid), 0, nx_ * ny_)
  pm.solid_count = 0
  build_air_lists()
  bake_ambient_basis()
  0
}

///|
/// Zero the velocity, temperature and pressure fields.
#export_name("clear")
pub fn clear() -> Unit {
  let bytes = pm.nx * pm.ny * 4
  mem_fill(addr_of_f32(u), 0, bytes)
  mem_fill(addr_of_f32(v), 0, bytes)
  mem_fill(addr_of_f32(t), 0, bytes)
  mem_fill(addr_of_f32(p), 0, bytes)
}

///|
/// Set the ambient wind velocity (x, y) and temperature bias.
#export_name("setAmbient")
pub fn set_ambient(x : Double, y : Double, temp : Double) -> Unit {
  pm.ambient_x = x
  pm.ambient_y = y
  pm.ambient_t = temp
}

// SOR 求解 Laplace：左右为 Dirichlet 坡道，地面与顶面 Neumann 镜像；速度 = ∇φ。
// 暂借 p 作缓冲，结束清零

///|
fn bake_ambient_basis() -> Unit {
  let nx = pm.nx
  let ny = pm.ny
  for j in 0..<ny {
    let row = j * nx
    for i in 0..<nx {
      p[i + row] = Float::from_int(i)
    }
  }
  let omega = 1.85
  for _ in 0..<200 {
    // 实际从不触发早停，与固定 200 迭代逐位一致；若调整 ω 或网格使其触发，须重新核对 golden
    let mut maxd = 0.0
    for j in 1..<(ny - 1) {
      let row = j * nx
      for i in 1..<(nx - 1) {
        let idx = i + row
        if solid[idx] != b'\x00' {
          continue
        }
        let p_l : Double = if solid[idx - 1] != b'\x00' {
          if i - 1 == 0 {
            0.0
          } else {
            p[idx].to_double()
          }
        } else {
          p[idx - 1].to_double()
        }
        let p_r : Double = if solid[idx + 1] != b'\x00' {
          if i + 1 == nx - 1 {
            (nx - 1).to_double()
          } else {
            p[idx].to_double()
          }
        } else {
          p[idx + 1].to_double()
        }
        let p_u : Double = if solid[idx - nx] != b'\x00' {
          p[idx].to_double()
        } else {
          p[idx - nx].to_double()
        }
        let p_d : Double = if solid[idx + nx] != b'\x00' {
          p[idx].to_double()
        } else {
          p[idx + nx].to_double()
        }
        let np = p[idx].to_double() +
          omega * ((p_l + p_r + p_u + p_d) * 0.25 - p[idx].to_double())
        let d = (np - p[idx].to_double()).abs()
        if d > maxd {
          maxd = d
        }
        p[idx] = Float::from_double(np)
      }
    }
    if maxd < 1.0e-6 {
      break
    }
  }
  let bytes = nx * ny * 4
  mem_fill(addr_of_f32(fx_u), 0, bytes)
  mem_fill(addr_of_f32(fx_v), 0, bytes)
  for j in 1..<(ny - 1) {
    let row = j * nx
    for i in 1..<(nx - 1) {
      let idx = i + row
      if solid[idx] != b'\x00' {
        continue
      }
      let p_l : Double = if solid[idx - 1] != b'\x00' {
        if i - 1 == 0 {
          0.0
        } else {
          p[idx].to_double()
        }
      } else {
        p[idx - 1].to_double()
      }
      let p_r : Double = if solid[idx + 1] != b'\x00' {
        if i + 1 == nx - 1 {
          (nx - 1).to_double()
        } else {
          p[idx].to_double()
        }
      } else {
        p[idx + 1].to_double()
      }
      let p_u : Double = if solid[idx - nx] != b'\x00' {
        p[idx].to_double()
      } else {
        p[idx - nx].to_double()
      }
      let p_d : Double = if solid[idx + nx] != b'\x00' {
        p[idx].to_double()
      } else {
        p[idx + nx].to_double()
      }
      fx_u[idx] = Float::from_double((p_r - p_l) * 0.5)
      fx_v[idx] = Float::from_double((p_d - p_u) * 0.5)
    }
  }
  mem_fill(addr_of_f32(p), 0, bytes)
}

///|
fn build_air_lists() -> Unit {
  let nx = pm.nx
  let ny = pm.ny
  mem_fill(addr_of_u8(bulk), 0, nx * ny)
  let mut c = 0
  let mut ce = 0
  let mut co = 0
  for j in 1..<(ny - 1) {
    let row = j * nx
    for i in 1..<(nx - 1) {
      let idx = i + row
      if solid[idx] != b'\x00' {
        continue
      }
      air_list[c] = idx
      air_i[c] = i
      air_j[c] = j
      c = c + 1
      if ((i + j) & 1) == 0 {
        air_even[ce] = idx
        ce = ce + 1
      } else {
        air_odd[co] = idx
        co = co + 1
      }
      if solid[idx - 1] == b'\x00' &&
        solid[idx + 1] == b'\x00' &&
        solid[idx - nx] == b'\x00' &&
        solid[idx + nx] == b'\x00' {
        bulk[idx] = b'\x01'
      }
    }
  }
  pm.air_count = c
  // JavaScriptCore（Safari）会误编译无地形时的 gs_pair，故纯空域改走标量
  if pm.solid_count == 0 {
    mem_fill(addr_of_u8(bulk), 0, nx * ny)
  }
  pm.air_even_count = plan_gs(air_even, ce)
  pm.air_odd_count = plan_gs(air_odd, co)
}

///|
// 地形不变时，红黑扫描中能成对执行的格点也不变。原地压缩，负下标代表一对，保留写入顺序。
fn plan_gs(list : FixedArray[Int], count : Int) -> Int {
  let mut read = 0
  let mut write = 0
  while read < count {
    let a = list[read]
    let pair = read + 1 < count &&
      list[read + 1] == a + 2 &&
      bulk[a] != b'\x00' &&
      bulk[a + 2] != b'\x00'
    list[write] = if pair { -a } else { a }
    read = read + (if pair { 2 } else { 1 })
    write = write + 1
  }
  write
}

///|
/// Rebuild the solid index from the terrain mask and rebake the ambient basis.
#export_name("rebuildSolid")
pub fn rebuild_solid() -> Unit {
  let nx = pm.nx
  let ny = pm.ny
  let mut c = 0
  for j in 0..<ny {
    let row = j * nx
    for i in 0..<nx {
      let idx = i + row
      if solid[idx] != b'\x00' {
        solid_list[c] = idx
        c = c + 1
      }
    }
  }
  pm.solid_count = c
  build_air_lists()
  bake_ambient_basis()
}

// 调用方已乘 dt；随后的平流与投影把它塑造成带卷吸的射流

///|
/// Inject momentum at (wx, wy) in direction (fx, fy) within a radius, with falloff.
#export_name("addForce")
pub fn add_force(
  wx : Double,
  wy : Double,
  fx : Double,
  fy : Double,
  amount : Double,
  radius : Double,
) -> Unit {
  let len = (fx * fx + fy * fy).sqrt()
  if len < 1.0e-6 {
    return
  }
  let dxu = fx / len
  let dyv = fy / len
  let nx = pm.nx
  let ny = pm.ny
  let gr = radius / pm.cell
  let gx = wx / pm.cell - 0.5 + pm.ox.to_double()
  let gy = wy / pm.cell - 0.5 + pm.oy.to_double()
  let mut x0 = (gx - gr).floor().to_int()
  if x0 < 1 {
    x0 = 1
  }
  let mut x1 = (gx + gr).ceil().to_int()
  if x1 > nx - 2 {
    x1 = nx - 2
  }
  let mut y0 = (gy - gr).floor().to_int()
  if y0 < 1 {
    y0 = 1
  }
  let mut y1 = (gy + gr).ceil().to_int()
  if y1 > ny - 2 {
    y1 = ny - 2
  }
  for j in y0..<(y1 + 1) {
    let row = j * nx
    for i in x0..<(x1 + 1) {
      let idx = i + row
      if solid[idx] != b'\x00' {
        continue
      }
      let dx = i.to_double() - gx
      let dy = j.to_double() - gy
      let d = (dx * dx + dy * dy).sqrt()
      if d >= gr {
        continue
      }
      let falloff = 1.0 - d / gr
      u[idx] = Float::from_double(u[idx].to_double() + amount * dxu * falloff)
      v[idx] = Float::from_double(v[idx].to_double() + amount * dyv * falloff)
    }
  }
}

///|
/// Inject heat at (wx, wy) within the source radius (negative cools), clamped to ±t_max.
#export_name("addHeat")
pub fn add_heat(wx : Double, wy : Double, amount : Double) -> Unit {
  let nx = pm.nx
  let ny = pm.ny
  let gr = pm.source_radius / pm.cell
  let gx = wx / pm.cell - 0.5 + pm.ox.to_double()
  let gy = wy / pm.cell - 0.5 + pm.oy.to_double()
  let mut x0 = (gx - gr).floor().to_int()
  if x0 < 1 {
    x0 = 1
  }
  let mut x1 = (gx + gr).ceil().to_int()
  if x1 > nx - 2 {
    x1 = nx - 2
  }
  let mut y0 = (gy - gr).floor().to_int()
  if y0 < 1 {
    y0 = 1
  }
  let mut y1 = (gy + gr).ceil().to_int()
  if y1 > ny - 2 {
    y1 = ny - 2
  }
  for j in y0..<(y1 + 1) {
    let row = j * nx
    for i in x0..<(x1 + 1) {
      let idx = i + row
      if solid[idx] != b'\x00' {
        continue
      }
      let dx = i.to_double() - gx
      let dy = j.to_double() - gy
      let d = (dx * dx + dy * dy).sqrt()
      if d >= gr {
        continue
      }
      let falloff = 1.0 - d / gr
      let mut val = t[idx].to_double() + amount * falloff
      if val > pm.t_max {
        val = pm.t_max
      } else if val < -pm.t_max {
        val = -pm.t_max
      }
      t[idx] = Float::from_double(val)
    }
  }
}

///|
/// Sample the flow velocity at (wx, wy) (incl. ambient); result via out_x/out_y.
#export_name("sampleVelocity")
pub fn sample_velocity(wx : Double, wy : Double) -> Unit {
  let nx = pm.nx
  let ny = pm.ny
  let mut gx = wx / pm.cell - 0.5 + pm.ox.to_double()
  let mut gy = wy / pm.cell - 0.5 + pm.oy.to_double()
  if gx < 0.0 {
    gx = 0.0
  } else if gx > nx.to_double() - 1.001 {
    gx = nx.to_double() - 1.001
  }
  if gy < 0.0 {
    gy = 0.0
  } else if gy > ny.to_double() - 1.001 {
    gy = ny.to_double() - 1.001
  }
  let i0 = gx.floor().to_int()
  let j0 = gy.floor().to_int()
  let fx = gx - i0.to_double()
  let fy = gy - j0.to_double()
  let a = i0 + j0 * nx
  let b = a + 1
  let c = a + nx
  let d = c + 1
  let w00 = (1.0 - fx) * (1.0 - fy)
  let w10 = fx * (1.0 - fy)
  let w01 = (1.0 - fx) * fy
  let w11 = fx * fy
  // ambient_y 直接叠加，没有烘焙垂直基场
  pm.out_vx = u[a].to_double() * w00 +
    u[b].to_double() * w10 +
    u[c].to_double() * w01 +
    u[d].to_double() * w11 +
    pm.ambient_x *
    (
      fx_u[a].to_double() * w00 +
      fx_u[b].to_double() * w10 +
      fx_u[c].to_double() * w01 +
      fx_u[d].to_double() * w11
    )
  pm.out_vy = v[a].to_double() * w00 +
    v[b].to_double() * w10 +
    v[c].to_double() * w01 +
    v[d].to_double() * w11 +
    pm.ambient_x *
    (
      fx_v[a].to_double() * w00 +
      fx_v[b].to_double() * w10 +
      fx_v[c].to_double() * w01 +
      fx_v[d].to_double() * w11
    ) +
    pm.ambient_y
}

///|
/// Sampled velocity X component (after sample_velocity).
#export_name("outX")
pub fn out_x() -> Double {
  pm.out_vx
}

///|
/// Sampled velocity Y component (after sample_velocity).
#export_name("outY")
pub fn out_y() -> Double {
  pm.out_vy
}

// 操作数顺序固定：逐位契约，流体与示踪共用

///|
fn bilinear4(
  f : FixedArray[Float],
  nx : Int,
  gx : Double,
  gy : Double,
) -> Double {
  let i0 = gx.floor().to_int()
  let j0 = gy.floor().to_int()
  let fx = gx - i0.to_double()
  let fy = gy - j0.to_double()
  let a = i0 + j0 * nx
  f[a].to_double() * (1.0 - fx) * (1.0 - fy) +
  f[a + 1].to_double() * fx * (1.0 - fy) +
  f[a + nx].to_double() * (1.0 - fx) * fy +
  f[a + nx + 1].to_double() * fx * fy
}

///|
/// Sample the total temperature at (wx, wy) = field temperature + ambient bias.
#export_name("sampleTemp")
pub fn sample_temp(wx : Double, wy : Double) -> Double {
  let nx = pm.nx
  let ny = pm.ny
  let mut gx = wx / pm.cell - 0.5 + pm.ox.to_double()
  let mut gy = wy / pm.cell - 0.5 + pm.oy.to_double()
  if gx < 0.0 {
    gx = 0.0
  } else if gx > nx.to_double() - 1.001 {
    gx = nx.to_double() - 1.001
  }
  if gy < 0.0 {
    gy = 0.0
  } else if gy > ny.to_double() - 1.001 {
    gy = ny.to_double() - 1.001
  }
  bilinear4(t, nx, gx, gy) + pm.ambient_t
}

///|
fn copy_fields() -> Unit {
  let bytes = pm.nx * pm.ny * 4
  mem_copy(addr_of_f32(u0), addr_of_f32(u), bytes)
  mem_copy(addr_of_f32(v0), addr_of_f32(v), bytes)
  mem_copy(addr_of_f32(t0), addr_of_f32(t), bytes)
}

///|
fn interpolate(
  src : FixedArray[Float],
  a : Int,
  nx : Int,
  fx : Double,
  fy : Double,
) -> Float {
  Float::from_double(
    src[a].to_double() * (1.0 - fx) * (1.0 - fy) +
    src[a + 1].to_double() * fx * (1.0 - fy) +
    src[a + nx].to_double() * (1.0 - fx) * fy +
    src[a + nx + 1].to_double() * fx * fy,
  )
}

///|
// 三场共用回溯坐标。回推值仍经 f32 舍入，但直接送入校正，不再写回整张网格。
fn advect_pass(dt : Double, reverse : Bool) -> Unit {
  let nx = pm.nx
  let ny = pm.ny
  let dt0 = if reverse { -(dt / pm.cell) } else { dt / pm.cell }
  let ac = pm.air_count
  for m in 0..<ac {
    let idx = air_list[m]
    let mut x = air_i[m].to_double() - dt0 * u0[idx].to_double()
    let mut y = air_j[m].to_double() - dt0 * v0[idx].to_double()
    if x < 0.5 {
      x = 0.5
    } else if x > nx.to_double() - 1.5 {
      x = nx.to_double() - 1.5
    }
    if y < 0.5 {
      y = 0.5
    } else if y > ny.to_double() - 1.5 {
      y = ny.to_double() - 1.5
    }
    let i0 = x.to_int()
    let j0 = y.to_int()
    let fx = x - i0.to_double()
    let fy = y - j0.to_double()
    let a = i0 + j0 * nx
    if reverse {
      correct_cell(
        idx,
        u,
        u0,
        forward_u[idx],
        interpolate(forward_u, a, nx, fx, fy),
        pm.vel_damping,
      )
      correct_cell(
        idx,
        v,
        v0,
        forward_v[idx],
        interpolate(forward_v, a, nx, fx, fy),
        pm.vel_damping,
      )
      correct_cell(
        idx,
        t,
        t0,
        forward_t[idx],
        interpolate(forward_t, a, nx, fx, fy),
        pm.t_damping,
      )
    } else {
      forward_u[idx] = interpolate(u0, a, nx, fx, fy)
      forward_v[idx] = interpolate(v0, a, nx, fx, fy)
      forward_t[idx] = interpolate(t0, a, nx, fx, fy)
    }
  }
}

// 9 邻域钳制防过冲

///|
fn correct_cell(
  idx : Int,
  dst : FixedArray[Float],
  src : FixedArray[Float],
  forward : Float,
  backward : Float,
  damping : Double,
) -> Unit {
  let nx = pm.nx
  let center = src[idx].to_double()
  let mut val = forward.to_double() + (center - backward.to_double()) * 0.5
  // 中心值已给出一侧边界。常见的平滑区只需找到另一个包住校正值的邻点。
  if val > center {
    let mut hi = center
    for row in -1..<2 {
      let start = idx + row * nx
      for col in -1..<2 {
        let s = src[start + col].to_double()
        if s >= val {
          dst[idx] = Float::from_double(val * damping)
          return
        }
        if s > hi {
          hi = s
        }
      }
    }
    val = hi
  } else if val < center {
    let mut lo = center
    for row in -1..<2 {
      let start = idx + row * nx
      for col in -1..<2 {
        let s = src[start + col].to_double()
        if s <= val {
          dst[idx] = Float::from_double(val * damping)
          return
        }
        if s < lo {
          lo = s
        }
      }
    }
    val = lo
  }
  dst[idx] = Float::from_double(val * damping)
}

///|
fn apply_buoyancy(dt : Double) -> Unit {
  buoyancy2(pm.buoyancy * dt, pm.ambient_t)
}

// 开放大气的替身：风与热流出地图后被吸收，不撞外壁反射回来

///|
fn apply_sponge() -> Unit {
  let m = pm.margin_cells
  if m <= 0 {
    return
  }
  let nx = pm.nx
  let ny = pm.ny
  let md = m.to_double()
  for j in 1..<(ny - 1) {
    let row = j * nx
    for i in 1..<(m + 1) {
      let s = (md - i.to_double()) / md
      let kv = Float::from_double(
        pm.sponge_vel_in + (pm.sponge_vel_out - pm.sponge_vel_in) * s,
      )
      let kt = Float::from_double(1.0 + (pm.sponge_t_out - 1.0) * s)
      let l = i + row
      let r = nx - 1 - i + row
      u[l] = u[l] * kv
      v[l] = v[l] * kv
      t[l] = t[l] * kt
      u[r] = u[r] * kv
      v[r] = v[r] * kv
      t[r] = t[r] * kt
    }
  }
  for j in 1..<(m + 1) {
    let row = j * nx
    let s = (md - j.to_double()) / md
    let kv = Float::from_double(
      pm.sponge_vel_in + (pm.sponge_vel_out - pm.sponge_vel_in) * s,
    )
    let kt = Float::from_double(1.0 + (pm.sponge_t_out - 1.0) * s)
    for i in (m + 1)..<(nx - m - 1) {
      let idx = i + row
      u[idx] = u[idx] * kv
      v[idx] = v[idx] * kv
      t[idx] = t[idx] * kt
    }
  }
}

///|
fn project_div() -> Unit {
  let h = pm.cell
  let inv2h = 1.0 / (2.0 * h)
  let h2 = h * h
  let nx = pm.nx
  let ac = pm.air_count
  for m in 0..<ac {
    let idx = air_list[m]
    let u_r : Double = if solid[idx + 1] != b'\x00' {
      0.0
    } else {
      u[idx + 1].to_double()
    }
    let u_l : Double = if solid[idx - 1] != b'\x00' {
      0.0
    } else {
      u[idx - 1].to_double()
    }
    let v_d : Double = if solid[idx + nx] != b'\x00' {
      0.0
    } else {
      v[idx + nx].to_double()
    }
    let v_u : Double = if solid[idx - nx] != b'\x00' {
      0.0
    } else {
      v[idx - nx].to_double()
    }
    // f32 往返不可省：逐位契约
    let d = Float::from_double((u_r - u_l + v_d - v_u) * inv2h)
    div_h2[idx] = h2 * d.to_double()
  }
}

// 红黑 Gauss-Seidel，压强热启动。
// 不用 SOR：其 SIMD 会读同一写入目标，触发 JavaScriptCore 误编译

///|
fn gs_cell(idx : Int) -> Unit {
  let nx = pm.nx
  if bulk[idx] != b'\x00' {
    p[idx] = Float::from_double(
      (
        p[idx - 1].to_double() +
        p[idx + 1].to_double() +
        p[idx - nx].to_double() +
        p[idx + nx].to_double() -
        div_h2[idx]
      ) *
      0.25,
    )
  } else {
    let p_l : Double = if solid[idx - 1] != b'\x00' {
      p[idx].to_double()
    } else {
      p[idx - 1].to_double()
    }
    let p_r : Double = if solid[idx + 1] != b'\x00' {
      p[idx].to_double()
    } else {
      p[idx + 1].to_double()
    }
    let p_u : Double = if solid[idx - nx] != b'\x00' {
      p[idx].to_double()
    } else {
      p[idx - nx].to_double()
    }
    let p_d : Double = if solid[idx + nx] != b'\x00' {
      p[idx].to_double()
    } else {
      p[idx + nx].to_double()
    }
    p[idx] = Float::from_double((p_l + p_r + p_u + p_d - div_h2[idx]) * 0.25)
  }
}

///|
fn project_gs() -> Unit {
  for _ in 0..<pm.iterations {
    for phase in 0..<2 {
      let list = if phase == 0 { air_even } else { air_odd }
      let n = if phase == 0 { pm.air_even_count } else { pm.air_odd_count }
      for k in 0..<n {
        let a = list[k]
        if a < 0 {
          gs_pair(-a)
        } else {
          gs_cell(a)
        }
      }
    }
  }
}

///|
fn project_grad() -> Unit {
  let inv2h = 1.0 / (2.0 * pm.cell)
  let nx = pm.nx
  let ac = pm.air_count
  for m in 0..<ac {
    let idx = air_list[m]
    let p_l : Double = if solid[idx - 1] != b'\x00' {
      p[idx].to_double()
    } else {
      p[idx - 1].to_double()
    }
    let p_r : Double = if solid[idx + 1] != b'\x00' {
      p[idx].to_double()
    } else {
      p[idx + 1].to_double()
    }
    let p_u : Double = if solid[idx - nx] != b'\x00' {
      p[idx].to_double()
    } else {
      p[idx - nx].to_double()
    }
    let p_d : Double = if solid[idx + nx] != b'\x00' {
      p[idx].to_double()
    } else {
      p[idx + nx].to_double()
    }
    u[idx] = Float::from_double(u[idx].to_double() - (p_r - p_l) * inv2h)
    v[idx] = Float::from_double(v[idx].to_double() - (p_d - p_u) * inv2h)
  }
}

///|
fn project() -> Unit {
  project_div()
  project_gs()
  project_grad()
}

///|
/// Advance the fluid simulation by dt (seconds): buoyancy, advection, sponge, projection.
#export_name("step")
pub fn step(dt : Double) -> Unit {
  apply_buoyancy(dt)
  copy_fields()
  advect_pass(dt, false)
  advect_pass(dt, true)
  apply_sponge()
  project()
  enforce_boundary()
}

///|
fn enforce_boundary() -> Unit {
  for k in 0..<pm.solid_count {
    let idx = solid_list[k]
    u[idx] = 0.0
    v[idx] = 0.0
    t[idx] = 0.0
  }
}

///|
/// Linear-memory address of the velocity X field (Float32Array, nx*ny).
#export_name("fieldU")
pub fn field_u() -> Int {
  addr_of_f32(u)
}

///|
/// Linear-memory address of the velocity Y field (Float32Array, nx*ny).
#export_name("fieldV")
pub fn field_v() -> Int {
  addr_of_f32(v)
}

///|
/// Linear-memory address of the temperature field (Float32Array, nx*ny).
#export_name("fieldT")
pub fn field_t() -> Int {
  addr_of_f32(t)
}

///|
/// Linear-memory address of the solid mask (Uint8Array, nx*ny; nonzero = solid).
#export_name("solidBuf")
pub fn solid_buf() -> Int {
  addr_of_u8(solid)
}

///|
/// Linear-memory address of the ambient basis velocity X field (Float32Array).
#export_name("fieldFxU")
pub fn field_fx_u() -> Int {
  addr_of_f32(fx_u)
}

///|
/// Linear-memory address of the ambient basis velocity Y field (Float32Array).
#export_name("fieldFxV")
pub fn field_fx_v() -> Int {
  addr_of_f32(fx_v)
}

///|
/// Maximum grid width (nx) supported by the fixed-capacity kernel.
#export_name("fMaxNx")
pub fn f_max_nx() -> Int {
  grid_max_nx
}

///|
/// Maximum grid height (ny) supported by the fixed-capacity kernel.
#export_name("fMaxNy")
pub fn f_max_ny() -> Int {
  grid_max_ny
}
