///|
test "canary 读写回环" {
  @sfengine.canary_set(0, 1234567)
  @sfengine.canary_set(3, -42)
  @test.assert_eq(@sfengine.canary_get(0), 1234567)
  @test.assert_eq(@sfengine.canary_get(3), -42)
  @test.assert_eq(@sfengine.canary_len(), 4)
}
