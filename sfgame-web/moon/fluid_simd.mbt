// 同奇偶相邻两格（b = a + 2）打包成 f64x2，与标量逐位等价。
// f32 数组里相距 2 格的值不相邻，不能 load32x2 直取：
// lanes02 把 lane0 与 lane2 移到低 8 字节，再升为 f64

///|
fn lanes02(v : V128) -> V128 {
  @v128.f64x2_promote_low_f32x4(
    @v128.i8x16_shuffle(
      v, v, 0, 1, 2, 3, 8, 9, 10, 11, 4, 5, 6, 7, 12, 13, 14, 15,
    ),
  )
}

///|
fn gs_pair(a : Int) -> Unit {
  let nx = pm.nx
  let off = a * 4
  let v1 = v128_load4_f32(p, off - 4)
  let v2 = v128_load4_f32(p, off + 4)
  let ha = lanes02(v1)
  let hb = @v128.f64x2_promote_low_f32x4(
    @v128.i8x16_shuffle(
      v1, v2, 8, 9, 10, 11, 24, 25, 26, 27, 4, 5, 6, 7, 12, 13, 14, 15,
    ),
  )
  let h = @v128.f64x2_add(ha, hb)
  let vu = lanes02(v128_load4_f32(p, off - nx * 4))
  let vd = lanes02(v128_load4_f32(p, off + nx * 4))
  let t = @v128.f64x2_add(h, vu)
  let s = @v128.f64x2_add(t, vd)
  let d = v128_load1_f64_lane1(
    div_h2,
    (a + 2) * 8,
    v128_load1_f64(div_h2, a * 8),
  )
  let s = @v128.f64x2_mul(@v128.f64x2_sub(s, d), @v128.f64x2_splat(0.25))
  let f = @v128.f32x4_demote_f64x2_zero(s)
  v128_store1_f32_lane0(p, off, f)
  v128_store1_f32_lane1(p, off + 8, f)
}

///|
fn buoyancy2(k : Double, a_t : Double) -> Unit {
  let nx = pm.nx
  let ny = pm.ny
  let kv = @v128.f64x2_splat(k)
  let av = @v128.f64x2_splat(a_t)
  let last = nx - 2
  for j in 1..<(ny - 1) {
    let row = j * nx
    let mut i = 1
    while i + 1 <= last {
      let idx = i + row
      let vp = @v128.f64x2_promote_low_f32x4(v128_load4_f32(v, idx * 4))
      let tp = @v128.f64x2_promote_low_f32x4(v128_load4_f32(t, idx * 4))
      let s = @v128.f64x2_sub(vp, @v128.f64x2_mul(kv, @v128.f64x2_add(tp, av)))
      let f = @v128.f32x4_demote_f64x2_zero(s)
      v128_store1_f32_lane0(v, idx * 4, f)
      v128_store1_f32_lane1(v, (idx + 1) * 4, f)
      i = i + 2
    }
    if i <= last {
      let idx = i + row
      v[idx] = Float::from_double(
        v[idx].to_double() - k * (t[idx].to_double() + a_t),
      )
    }
  }
}
