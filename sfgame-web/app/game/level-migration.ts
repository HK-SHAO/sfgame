// 历史存档迁移映射：旧「全字段 hash」→ 内置关卡 id。
// 进度键曾基于全 JSON 内容 hash，玩家现有存档键 = 当时发布的关卡内容 hash；
// 新方案内置进度键 = 关卡 id，故把旧 hash 键直接换算成 id（progress/cloud 迁移用）。
// 覆盖两代内容：当前发布（25 关）+ 33caf96 时 22-25 关旧内容。
export const LEGACY_HASH_TO_ID: Readonly<Record<string, string>> = {
  // 当前发布内容（25 关）
  '17q6afj': 'luo-yu',
  '1ngm3ay': 'fu-yao',
  '421l6e': 'xin-feng',
  '147r4cj': 'chao-xi',
  '19cqvdz': 'hui-gui',
  'ia8iky': 'ying-huo',
  '1uep4m8': 'bing-jiao',
  '1t3ka99': 'gu-feng',
  '1g6vssl': 'zhong-bai',
  '1hkqs57': 'fen-feng',
  '1xthkh2': 'chu-shuang',
  '8joeed': 'ni-lu',
  '3lyqi2': 'ji-bai',
  '1r5c88b': 'zhuo-yuan',
  '1giga5y': 'tian-qian',
  'cl84be': 'zhui-xing',
  '10eantc': 'hui-yin',
  'mu1thc': 'tian-ti',
  '14phgq1': 'chuan-tang',
  '1vxy98l': 'gui-xu',
  'l2ahpm': 'luo-ying',
  '165wbr8': 'feng-ling',
  'dqyskj': 'kou-men',
  '1fvc9z5': 'yun-tan',
  'n7x0d5': 'man-tian',
  // 33caf96 时的 22-25 关旧内容
  '7hx2y6': 'feng-ling',
  '1j56o8h': 'kou-men',
  'nmcnjr': 'yun-tan',
  'wij71x': 'man-tian',
}
