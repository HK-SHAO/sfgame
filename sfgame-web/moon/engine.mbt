// canary 缓冲：宿主据此核对“导出地址 = 数组数据区首”，全部零拷贝视图都建立在它之上

///|
let canary : FixedArray[Int] = FixedArray::make(4, 0)

///|
/// Linear-memory address of the canary buffer (4 i32), for host-side FFI handshake.
#export_name("canary_buf")
pub fn canary_buf() -> Int {
  addr_of_i32(canary)
}

///|
/// Canary buffer length (always 4).
#export_name("canary_len")
pub fn canary_len() -> Int {
  4
}

///|
/// Write one canary slot (host verifies address round-trip).
#export_name("canary_set")
pub fn canary_set(i : Int, v : Int) -> Unit {
  canary[i] = v
}

///|
/// Read one canary slot (host verifies address round-trip).
#export_name("canary_get")
pub fn canary_get(i : Int) -> Int {
  canary[i]
}
