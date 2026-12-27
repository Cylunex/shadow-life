# 日常记录与周期提醒改进

2026-12-12 · 以下改动基于 Life 本地合成数据回放。外部项目用于对照设计及实现，没有引入第三方源码或运行依赖。

## 参考和取舍

| 使用场景         | 参考项目                                                                                                                                                                                                                                                                                                                                                           | 在 Life 中如何使用                                                                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 找月付费用       | [Actual Budget 的计划识别](https://github.com/actualbudget/actual/blob/ffcd266491670c89f166cde298775d4de5c73ce7/packages/loot-core/src/server/schedules/find-schedules.ts#L24-L102)、[Subscription Detector](https://github.com/GiGurra/subscription-detector)                                                                                                     | 在「预算与周期事项 → 从账单找周期费用」查看历史支出和预计日期，点每一笔可核对原账。选择「填入周期事项」后，仍可修改日期和金额。只有保存才创建计划。                               |
| 判断价格变化     | [Sure 的价格变化检测](https://github.com/we-promise/sure/blob/1c6af30e4bc0730486159b4bc58c38b3d9f497bd/app/models/recurring_transaction/price_change_detector.rb#L2-L12)、[Ghost Subscriptions](https://github.com/Max35j/ghost-subscriptions)                                                                                                                     | 同一候选允许一次持续变价。旧价和新价各需至少两期。单次折扣、重复扣费和无规律波动不作推荐。                                                                                        |
| 再吃一次         | [Nutrition](https://github.com/RoubingMENG/nutrition)、[MacroTracker](https://github.com/gianwski/MacroTracker#readme)                                                                                                                                                                                                                                             | 打开原餐，选择新日期和餐次，逐项调整实吃比例或移除菜品。保留原份营养，实吃比例只算一次。另一次的重量按估算处理，不复制付款、附件和原餐时间。                                      |
| 复盘和晨评       | [Nutritrace 的日期栏](https://github.com/TraceApps/nutritrace/blob/888c9664cd3a0222a9449cff506264097a2ae9b2/src/components/diary/WeekStrip.svelte#L194-L208)、[OpenVitals 的分日汇总](https://github.com/Hale-MTU/OpenVitals/blob/de5105438b7f6836816d6ca9105f64bdfb46815c/app/src/main/kotlin/tech/mmarca/openvitals/healthconnect/HealthAggregates.kt#L117-L133) | Web 在「健康与饮食复盘 → 七天对照」按日展示能量覆盖、主睡眠、训练和晨评，点日期看原记录。Android 周图用一个七天窗口，保留真实的 0，缺失的日期留白。                               |
| 按上次完成日提醒 | [Donetick](https://github.com/donetick/donetick)、[Track & Graph 的提醒计算](https://github.com/SamAmco/track-and-graph/blob/f611d178ce8d7b596cf4d20dab66fc07fbfcfb16/app/app/src/main/java/com/samco/trackandgraph/reminders/ReminderInteractor.kt#L234-L256)                                                                                                     | 在「记录 → 时间线 → 上次是什么时候」填写间隔。首次记录后按最后一次可见、有效的发生日计算。补写早期记录、撤销、关联核销作废和归档均会重新计算。到期时在 Web 今天页显示，留空关闭。 |
| 找回检索结果     | [Paperless-ngx 的保存视图](https://github.com/paperless-ngx/paperless-ngx/blob/3f9d45a5b7bdda8cbc12afc0572fa365f0b2602b/src-ui/src/app/data/saved-view.ts#L6-L19)、[Immich 的返回位置问题](https://github.com/immich-app/immich/issues/33932)                                                                                                                      | 从「查找功能」按关键词、领域和日期筛选，逐页加载。返回时保留本次结果和滚动位置。只有手动点保存，关键词和条件才按当前身份写入本机浏览器，最多十组，可单独移除。                    |
| 查看独立到访     | [Dawarich 的地点和到访](https://github.com/Freika/dawarich#places)                                                                                                                                                                                                                                                                                                 | 没有关联旅行的到访使用独立详情入口，有旅行的到访继续按行程权限读取。只有日期的记录保留原日历日。                                                                                  |

## 账单口径与边界

- 今天页按生效日期和延后时刻判断到期，点开仍回到原账期。总数与每页最多 20 条分开返回。净支出等于支出原额减退款，收入单列，点金额按日期和币种查看。
- [月付候选](../../server/kernel/src/recurring-suggestions.ts)只分析所选月及之前五个月内的已确认人民币支出。导入账单按平台和来源账号分组，其他记录需有明确的非现金付款方式。手记付款方式不能区分同一渠道下的不同账号。关联退款、来源冲突和已纳入有效计划的账目不会建议新建。
- 至少连续三个月，每月一笔，最后一笔发生于所选月或上月。日期允许在代表日附近浮动两天，月末按当月实际天数计算。单次分析超过 10000 条原始记录会终止，候选超过 50 项会提示截断。结果仅供核对，没有后台代扣、自动记账或自动建计划。
- 新建每月 30 日的计划选择「使用当月最后一天」后，在二月按月末执行，三月恢复到 30 日。既有计划已存的规则保持不变。

## 接口与兼容

- `life.today` 支持 `due_offset`，返回 `due_count` 及每一期的 `effective_due_on`。客户端可兼容缺少新字段的旧响应。
- `life.daily_record_check` 无显式目标时不预设三餐。指定数量或餐次的检查仍独立执行。有意向读取权限时返回同日、同时区的日记声明，记录移动或撤销后提示重新核对。记全状态和营养覆盖分别展示。
- `GET /api/money/recurring-suggestions?period=YYYY-MM` 与账目读取使用同一权限。只有用户点击保存后才经 `money.set_recurring_plan` 执行写入。
- `GET /api/health/week?to=YYYY-MM-DD` 只读本人七天活动和睡眠，截止日额外返回体重和训练摘要。Android 仅在旧服务返回 404 时切回按日读取。首页同时需要完整当天详情时，单独保留当天请求。
- 数据库迁移 [0080](../../server/database/migrations/0080_interval_reminders.sql) 新增可空的 `remind_after_days`。旧客户端更新时省略字段可保留原设置，显式传空关闭。仅在应用内展示，不发送系统推送。

## 离线验证

运行 `pnpm check` 校验合同、边界、类型和单测。运行 `pnpm test:full:offline` 通过临时 PostgreSQL 验证跨期账单、变价、退款、跨用户隔离和间隔历史。浏览器回归使用 `pnpm test:daily:web:offline` 和 [`pnpm test:daily:accuracy:offline`](../../scripts/test-daily-accuracy-offline.mjs)，覆盖读取失败恢复、25 条搜索、21 项到期、跨时区、餐食复用、月付建议和窄屏七天对照。
