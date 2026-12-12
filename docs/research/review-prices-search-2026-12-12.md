# 生活复盘、常购价和全局搜索

2026-12-12。对照以下九个项目的公开用法，在现有 Web、CLI 和查询接口中实现。计算使用 Life 已有的记录，不依赖外部分析或检索服务。

## 项目参考和使用入口

| 操作 | 参考 | Life 的实现 |
| --- | --- | --- |
| 定期回顾生活 | [ediurnum](https://github.com/ZZELAV/ediurnum#readme)提供周、月回顾，[Diurnal](https://github.com/zodac/diurnal#readme)按周和月观察记录变化。 | 在「计划 → 生活复盘」按领域和日期找历史复盘。可选今天、近七天、本周、上周、本月、上月，或手填 1 至 366 天。相同区间、时区和领域已生成时，直接打开原快照。 |
| 与上一期或更正前对照 | [Matomo 的时间范围对照](https://matomo.org/faq/reporting-tools/compare-date-ranges/)区分本期与上一期。 | 完整自然月对照前一个自然月，其他区间对照紧邻的等长区间。缺少上一期且时区相同时可以预填。重算后可按修订号核对之前的指标和来源。 |
| 按实际数量比价 | [PriceWitness](https://github.com/KanadeK/pricewitness#readme)强调单价可追溯，[Grocery Gauge](https://github.com/kauthamd/grocery-gauge#readme)整理历史单价与最低价。 | 按「查找功能 → 我的常购价」输入部分名称，选「比较同款」。有原单的商品也能从购买详情进入。最近和最低单价可直接打开原单。 |
| 判断本次价格是否高于以往 | [Receipt Radar](https://github.com/andrecedik/receipt-radar#readme)对照既往实付价格中位数。 | Life 按同款商品跨门店对照。价格口径、原币种、标准单位必须相同。展示样本量与差额，保留各自门店和日期。 |
| 查找记录和功能 | [cmdk](https://github.com/pacocoursey/cmdk#readme)提供键盘打开的命令菜单，[Joplin](https://joplinapp.org/help/apps/search/)支持短语与过滤条件，[Meilisearch](https://www.meilisearch.com/docs/reference/api/search/search-with-post)围绕匹配词截取摘要。 | 在主页面按 ⌘K 或 Ctrl+K 打开查找。可叠加日期和领域筛选，结果中标出命中内容。关键词按字面匹配，支持查找百分号、下划线和反斜杠。 |

## 复盘的统计范围

- 收支按原币种显示支出、退款、收入、净支出和净现金流。记录天数按所有币种的日期并集计算。例如人民币在 1、3 日有记录，日元在 2、3 日有记录，合计为 3 天。只在一侧有流水的币种不计算差额。
- 资料按所选时区统计有效收藏以及当前版本的最近阅读进度更新。一份旧资料本周更新阅读进度也会进入本周的来源。同日多次阅读不逐次计数。阅读状态只保存最后一次更新，无法还原完整阅读历史。
- 物品使用生成时的状态。持有但未填启用日期的物品单列，无法据此确定是否闲置。两份不同时间生成的复盘所含物品也可能不同。
- 每个领域最多保存 100 条来源引用，指标覆盖整个符合条件的集合。展示历史快照时检查当前用户及该快照的全部领域权限。来源链接打开当前记录，修订号用于核对生成时的版本。
- 已有复盘保留原值。点击「按当前事实重算」才会保存新修订，之前的指标、时间和来源继续可查。不需要数据库迁移。

## 比价示例

两张历史订单分别以每升 8 元、12 元购买同款茶。最新一天的单价为每升 14 元。历史中位价为每升 10 元，最近价高 4 元。若同一张订单有多行同款茶，先把可比行的金额与容量分别相加，再计算整单单价。拆行不会增加订单样本数。

- 比价使用所有符合条件的购买记录，翻页不改变统计。以升、千克或件为单位，标价扣减和实付行价分别计算。零价、未分配退款、缺少规格、扣减后单价为零等情况仍列出明细并说明原因。
- 每笔订单的可比单价保留六位小数。日期相同时按记录标识稳定选一笔展示，无法判断日内先后。最近一天的全部订单都排除在历史中位价外。偶数个样本取中间两项均值。
- 价格对照只反映个人已记录的订单。门店、促销和商品命名都可能影响结果，可打开原单核对。

## CLI 与接口

| 能力 | 参数与结果 |
| --- | --- |
| `life.reviews` | `domain` 筛选包含该领域的快照，`on` 筛选覆盖该日期的快照。精确匹配用 `from_on`、`to_on`、`time_zone`、`domains`。有 `next_offset` 时把它传给下一页的 `offset`。用 `id` 加 `revision` 读取指定修订。 |
| `life.purchase_prices` | `query` 匹配商品名或原单名称。指定 `product` 且未同时指定 `query`、`item_id` 时，返回 `comparisons`。分页仍使用 `before_on` 和 `before_id`。全局 `coverage` 与当前商品的样本量分开。 |
| `life.search` | 延续日期左闭右开约定，按字面查找。新分页游标使用固定长度摘要绑定查询、主体和购买详情权限，兼容此前的查询游标。 |

## 离线验证

- `pnpm check`、`pnpm test:client` 和 `pnpm test:full:offline` 覆盖[复盘版本与权限](../../server/database/test/review-history.test.ts)、[订单比价](../../server/database/test/purchase-prices.test.ts)、[检索摘要](../../server/database/test/html-library.test.ts)和[日期、精确差额](../../client/web/test/period-comparison.test.ts)。
- `pnpm test:daily:accuracy:offline` 运行[手机宽度端到端回归](../../scripts/fixtures/review-and-compare.mjs)。`pnpm test:daily:web:offline` 和 `pnpm test:consumption:web:offline` 验证其余日常记录、购买详情及金额依据流程。
