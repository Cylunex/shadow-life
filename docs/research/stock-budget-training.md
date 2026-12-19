# 库存查找、预算、次卡与训练

沿用 [Yuvomi 和家庭管理项目的对照](kitchen-and-home.md)，从手机和 Web 上的同一项日常任务出发检查。以下参考来自公开仓库的说明，未逐个安装或引入外部项目代码。计算规则是 Life 的产品取舍。

## 家里还有没有这批食材

[Grocery List](https://github.com/alessiomartini/grocery-list) 把已有物品与购物联系起来，[PantryPalWeb](https://github.com/Andrew-DLO/PantryPalWeb) 结合库存数量、效期与食谱，[PantryChef](https://github.com/HibaChamkhi/PantryChef) 关注食材到期提醒。原先用户要先加载更多，才能知道搜索是否漏掉后面的批次。

- `life.meal_planning` 在分页前组合 `stock_q` 和 `stock_state`。名称按兼容字符规范化后忽略大小写，百分号按字面匹配。更改条件从第一页开始，续页沿用评估日和时区。
- 数量为零单列「用完」。有余量的批次可查未标日期、日期已过、今天至第 7 天（含）或后两者的并集。日期只用于排序和提示。
- 筛选只影响批次列表。查牛奶时，食谱或购物清单中其他原料仍可抵扣对应库存。用户校正后重新读取，Web 同一筛选下保留仍在列表中的食谱操作区。
- 批次数很多时，可直接搜第 101 条。还应检查清空、快速换词、无结果、跨账号隔离和校正为零后移入「用完」。

## 这个月剩下的预算怎么分

[Daily Budget](https://github.com/mikolajpochec/daily-budget-app) 关注余额的重新分配，[BudgetLens](https://github.com/BKK31/budgetlens) 给出动态日额度，[SpendWise](https://github.com/hassancodeshub/SpendWise) 将预算与每日节奏联系起来。Life 原来的月累计数字需要用户自行换算。

- 当月且尚有余额时，按同一预算的币种和支出范围计算。日均可用 =（预算 − 已支出）÷ 含今天的剩余天数。已支出沿用预算统计的毛支出口径。金额向下截到六位小数，极小正数显示 `< 0.000001`。
- 已支出超过「预算 × 当月已过天数（含今天）÷ 当月总天数」时提示多用金额。月末、闰年二月、历史月份、分类预算和额度用尽分别验证。两个预算可能覆盖同一笔消费，不能将日均额度相加。

## 按我的空闲时间，次卡能用完吗

[Rep Ledger](https://github.com/snehil2804/gym-tracker) 记录预付套餐和已用次数，[Gym Management System](https://github.com/Youssef-Elshimy/Gym-Management-System) 同时关注余次与有效期。仅看「还剩几天」无法判断每周只去两天是否来得及。

- 有效且有到期日的次卡可试选每周可去的日期。按服务端读取时刻和卡片时区确定今天，从今天和启用日中较晚的日期开始，包含到期日。
- 默认每天用一个单位，按整周和余下天数计算可用日。排得下显示预计用完日，排不下显示到期剩余量。未选日期时显示操作提示。
- 试排只在当前界面计算，不扣次、不预约、不写日历。实际核销仍走原来的入口。验证同日到期、尚未开始、跨周、没有可用日以及试排前后真实余额一致。

## 保存训练时，哪些组会被记下

[Dinatos](https://github.com/bergercookie/dinatos) 从训练记录汇总训练量，[GymMane](https://github.com/InlitX/GymMane) 关注 Android 端现场记录，[IronLog](https://github.com/Sahilll15/ironlog) 将组、次数和休息放在同一训练流程中。Life 在录入和勾选完成之间有一步，容易把填过的组误认为已保存。

- 两端实时汇总已确认且有效的动作、组、次数和计时秒数。单侧动作按填写值计一次，时间与次数分列。哑铃重量的单双侧口径不足以推算总吨位。
- 已填写但未确认的组单列提示，不自动勾选，也不增加确认弹窗。验证撤销确认、混合计时与计次、空白占位组和最终写入内容。

## 物品成本的边界

[Cost Per Day](https://github.com/leoli-dev/cost-per-day) 以持有日均成本帮助判断使用价值。现有物品关联采购行只提供行金额等有限信息，可能涉及多件分摊，且缺少可靠的逐件净额与币种组合。后续已补齐[单件净额、退款分配与日均持有成本](holding-cost-and-calendar.md)，支持手填净额和按订单均摊。

## 验证入口

- `pnpm test:full:offline` 覆盖 PostgreSQL 筛选、HTTP 路由、查询合同与前端计算。
- 浏览器脚本 `test-daily-accuracy-offline.mjs`、`test-daily-workspaces-offline.mjs`、`test-consumption-web-offline.mjs`、`test-workout-menu-offline.mjs` 覆盖库存、购物、预算、次卡和训练。日常工作台脚本同时回读本地 skill 查询。
- Android 的 `LifeKitchenTest`、`LifeValueDisplayTest` 和 `LifePlanningToolsTest` 覆盖批次请求、窄屏切换筛选、搜索后清空并续页，以及两端共用的计算场景。
