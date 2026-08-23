# sfengine

Numerical core for the Shaofeng (烧风) game: an Eulerian fluid simulation with vertex batching and tracer particles, compiled to a single WebAssembly module
for in-game use.

- **Play the game**: <https://www.bilibili.com/toy/sf/index.html>
- **Gameplay video**: <https://www.bilibili.com/video/BV1w88367EgU>

## Kernels

- **Fluid** — Eulerian grid solver (temperature-driven buoyancy, MacCormack
  advection, red-black GS pressure projection with f64x2 SIMD).
- **Vertex batch** — GPU vertex assembly: SDF terrain (marching squares),
  rectangles/rings/arcs/strokes and dashed rings.
- **Tracers** — passive wind-field tracers with short trail history.

## Build target

The package is `wasm`-only (`supported_targets = "wasm"`, `foreign_library`).
It exposes a C-style FFI surface via `#export_name` — there is no `_start`;
the host JS calls exported functions directly and reads buffers through the
linear memory pointer returned by each `*_buf()` export.

## Memory contract

The linear memory is pinned to a fixed size at link time
(`memory-limits min=max 512 pages = 32 MB`) to cover the worst-case grid
(256×160) plus GC heap. Growing memory at runtime would detach host-side
`Float32Array` views, so growth is forbidden at the config level.

The `canary_*` exports verify the memory/FFI layout between the host and the
kernel — a handshake contract guarded by tests.

## Testing

```bash
moon test
```

White-box tests (`*_wbtest.mbt`) pin bit-exact invariants (SIMD/scalar
equivalence, FFI addressing, kernel limits); black-box tests exercise the
exported surface.

## License

[Apache-2.0](LICENSE)
