# 关卡工程补充

[SKILL.md](SKILL.md) 讲创作；本文讲验证与登记。源码：https://github.com/HK-SHAO/sfgame

## 关卡工坊

在 `sfgame-web/` 下运行，物理内核与游戏同一份 wasm：

```bash
# 单源落点图：每个格点放一个热源会怎样。改一次地形看一眼，难度一目了然
pnpm levels map levels/luo-yu.json
pnpm levels map levels/chen-bi.json --kind c

# 搜索：挂机检查、命中率、最优解与鲁棒性；多关一起给，共用线程池
pnpm levels search levels/luo-yu.json --out /tmp/found

# 试一个摆法，打印航迹（光羽就沿航迹摆）
pnpm levels try levels/luo-yu.json 40,30,h

# 验收全部内置关卡
pnpm levels check
```

- **首批命中率** = 随机摆放的过关比例，是难度的直接读数：教学关 ≥10%，中段 2–8%，收官关可以是 0（须有鲁棒解）
- **鲁棒** = 每个源向 8 个方向各挪 1 单位后仍过关的比例，须 ≥75%
- 不要用粗网格或半步率省时间：那是另一套物理，找到的解换回全精度多半失效
- 挂机不过关要看足 90 秒：环境风 >0.3 就能推着飞机沿平地慢慢蹭，站点别放在一马平川的下风处
- 搜索在 t = 0 放齐全部源；依赖"飞行中途放源"的打法搜不出来，不能据此断言无解

## 登记一关

1. `levels/<id>.json`，文件名 = 关卡 id
2. `app/game/levels.ts`：加 import，并把 id 放进所属篇章
3. `scripts/solutions.ts`：登记两条航线。`pace` 定 `par`，`feathers` 集齐光羽且鲁棒
4. `pnpm levels check levels/<id>.json`，再跑 `pnpm verify`

解法只在 `scripts/`，不随包发布。

## 校验

`levels/level.schema.json` 供编辑器补全；运行时以 `app/game/level-validate.ts` 为准（世界边界、网格容量、SDF 求值只能在那里查）。两者的静态边界由 `tests/level-schema.test.ts` 对齐。

## 直达链接

- `?lv=<id>` 内置关卡；`?lv=<base64url JSON>` 自制关卡
- `?s=x,y,h_x,y,c` 摆法，坐标两位小数
