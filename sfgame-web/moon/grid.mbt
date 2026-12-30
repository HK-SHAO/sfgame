// 容量上限的唯一出处；JS 侧镜像在 app/game/grid-limits.ts，由 tests/engine-wasm.test.ts 核对

///|
let grid_max_nx : Int = 256

///|
let grid_max_ny : Int = 160

///|
let grid_max_cells : Int = grid_max_nx * grid_max_ny
