# 从餐单到实际入库，以及家庭管理项目的取舍

以 [Yuvomi 的采购和库存](https://github.com/ulsklyc/yuvomi/blob/main/docs/SPEC.md#pantry-pantry-v1550) 为起点，另查了 16 个公开项目的项目说明。下面按用户要做的事情对照。外部项目仅作交互参考，未引入代码、服务或运行依赖，也未逐个安装试用。

## 已实现的采购流程

一份番茄炒蛋需要 2 个番茄，家里还有 1 个在餐单结束日有效。Web 打开「计划 → 餐单与购物清单」，可以生成完整清单，也可以选择「只买缺项」。Android 仍可自行选择库存核对日期。

1. 普通清单保留总需求 2 个，展示可用 1 个、缺口 1 个。缺项清单只列 1 个，不重复减库存。库存未知时采购量留空。两种算法沿用[清单数量规则](planning-and-library-2026-12-12.md)。
2. Web 先列待买，已买与跳过可展开。条目指向的餐次仍属于同一版餐单时，显示用在哪几餐。餐单重排后不把新餐次套到原清单。
3. 在 Web 或 Android 标记已买，库存不变。买回 3 个时，在已买项点「记录实际入库」，填 3 个，可改食材名、单位、日期及备注。普通清单不预填数量。缺项清单仅在采购量明确时预填，可改为实际数量。
4. 保存后，原清单的数字不变。该项可打开库存批次，查看当前余量。原有 1 个和新批次 3 个各自保留到期日。不创建消费或记餐，不根据食谱自动扣料。
5. 同一购物项仅对应一次直接入库。已关联的真实购买明细若有批次，复用该批次。恢复待买、再次标记、重试或批次用完都不会为同一来源再次增加库存。数量填错时校正原批次。分次到货、同一行拆多个到期日暂不支持，额外批次可单独记录。

### 接口与升级

- 先应用[迁移 0085](../../server/database/migrations/0085_shopping_stock_source.sql)。旧批次不按名称或时间猜测购物来源。已有明确购买明细关联的条目可回读对应批次。[回滚](../../server/database/migrations/down/0085_shopping_stock_source.sql)保留数量和购买来源，会丢失购物项到批次的直接关联。
- `life.meal_planning` 和 `life.kitchen_record` 的购物项增加可选 `stock_lot_id`。缺字段时客户端隐藏入库入口以兼容旧服务，显式空值才表示可建立关联。
- `life.set_food_stock` 支持同时传 `shopping_item_id` 和 `expected_shopping_item_revision`。若原项已关联购买，须传相同的 `purchase_item_id`。清单入库要求餐单读写权限、本人未取消清单、已买状态和正数。普通新建和批次校正仍走原命令。
- 复用时回执包含 `reused=true` 和已有余量。清单状态变化不撤销已经发生的入库。服务端在事务内锁定来源，依照购物项或购买行防重，不依赖当前页显示的库存。
- [数据库回归](../../server/database/test/stock-recipes.test.ts)覆盖并发、跨用户、权限、来源不符、用完后重放。[浏览器用例](../../scripts/test-daily-workspaces-offline.mjs)覆盖实际入库和按编号回读，[清单回归](../../scripts/test-daily-accuracy-offline.mjs)覆盖跨页库存、已知缺口与普通清单。Android 对应 Shadow App 的 LifeKitchenTest。

## 16 个项目的具体启发

| 项目 | 观察到的做法 | Life 的取舍 |
| --- | --- | --- |
| [Mise](https://github.com/durocodes/mise#readme) | 买完后填写各项入库量，可按常去商店路线整理 | 已做单项实际入库。货架顺序留给有明确门店的采购。 |
| [PlatoPlan](https://github.com/marabunta-labs/platoplan#readme) | 同屏对照食材需求、库存和待买量 | Web 已补缺项生成入口，保留总需求与冻结缺口两种含义。 |
| [Meals](https://github.com/bhr-tools/Meals#readme) | 采购条目显示哪些菜要用到它 | Web 已使用来源餐次和修订号，帮助判断是否还需要买。 |
| [Recipe → Grocery List](https://github.com/Vey87/grocery-list#readme) | 同一食材按单位分别汇总 | 保留同名同单位的合并规则。只在有可靠换算依据时合并克和袋。 |
| [Smart Pantry](https://github.com/InediblePie/smart_pantry#readme) | 导出时分开列待买与需检查库存的条目 | 后续可将「用量待核对」独立分组，减少重复购买。 |
| [Groly](https://github.com/peterthepeter/groly#readme) | 离线勾选，联网后同步 | Android 沿用本机队列。Web 离线编辑需先解决账号隔离和跨设备冲突。 |
| [EverShelf](https://github.com/dadaloop82/EverShelf#readme) | 能做的菜按临期食材加权，展示少量优先使用项 | 首页可从当前有效批次挑出最急的一项，直达现有「用这批食材找菜」。 |
| [Pantry Rhythm](https://github.com/Sam-ds/pantry-rhythm#readme) | 用真实耗尽周期估计补货时间，提前补货不算用完 | 复用[消耗品周期](../architecture/consumable-usage.md)。对用完事件不足的品类只展示已知余量。 |
| [DailyBread](https://github.com/lazaruslinux/dailybread#readme) | 晚餐、周餐单和按门店区分的购物清单集中展示 | 今天页优先显示晚餐与该餐仍待买的项目。 |
| [Kinwall](https://github.com/JohnDuprey/kinwall#readme) | 当日安排包含出门时间与明日预览 | 出门前显示下一段行程与行李缺项。缺少可靠耗时时保留原始出发时间。 |
| [Tribu](https://github.com/itsDNNS/tribu#readme) | 只读家庭看板展示下一件事与当日时间线 | 个人主页与公共屏幕分开。公共屏幕不默认展示健康、账单或原件。 |
| [Familily](https://github.com/PierrePetite/familily#readme) | 日历提示预约重叠 | 仅在起止时刻和时区明确时提示，日期型待办不占用全天。 |
| [IntelliKeep](https://github.com/henriquekraemer/intellikeep#readme) | 可按到期日或实际完成日重复 | 年检按固定日推进，滤芯按实际更换日推进。现有间隔提醒能承接后者。 |
| [OpenMaintenance](https://github.com/vtellier/OpenMaintenance#readme) | 设备退役后停止提醒并保留历史 | 物品退回、赠送、处置后，关联维护提醒应随持有状态停用。 |
| [micasa](https://github.com/micasa-dev/micasa#readme) | 维护记录、历史供应商和报价放在一起 | 在物品详情聚合已有维修事件与真实付款，单独标示报价。 |
| [MaintenanceLog](https://github.com/mitch-b/MaintenanceLog#readme) | 从家庭维护日志入手，提醒列为待做 | 先打通原物品、维护经过、票据的回看路径，复用间隔提醒。 |

## 后续优先顺序

1. **今晚做什么。** 从当天有效的餐单和未过期批次读出菜名、已知缺口和待核对项。需按日期查询所有匹配餐单，避免用最近 20 份列表代替全天汇总。
2. **实际用了多少。** 参考 [Yuvomi 的食谱扣减](https://github.com/ulsklyc/yuvomi/blob/main/server/services/pantry-take.js)。按食材确认关系和实际用量逐批扣减，过期批次排除，日期未知排后，不兼容单位原样保留。撤销仅冲回本次实际扣减，不覆盖后来的校正。
3. **还需花多少钱。** 用[可比历史单价](review-prices-search-2026-12-12.md)估算明确缺口，显示有价格的项数、门店、币种和日期。未知金额不当零元，不写账。
4. **物品维护与提醒。** 先验证延期完成、月底、退役三个场景，再让 Losna 复用同一查询。提醒和讨论不能自行修改库存或维护状态。
