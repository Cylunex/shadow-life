# 从月历找回记录，处理提醒、项目和行李清单

2026-12-12。本轮对照八个项目的日常操作，沿用 Life 的查询、命令和权限。Web 与 CLI 共用公开合同，未引入外部服务或新依赖。

## 对照项目和实际用法

| 场景               | 参考项目                                                                                                                                                                           | Life 的取舍                                                                                                                                                             |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 找回往年同日       | [ReminDiary](https://github.com/grantstephens/ReminDiary#readme)按年份呈现同日记录。                                                                                               | 「今天 → 最近动态 → 记录月历」按年份显示过去五年的同日总数，每年预览最多三条。点「查看当天全部」可逐页打开当天的来源。2 月 29 日只匹配闰年。                            |
| 找出记录集中的日子 | [Journal](https://github.com/phoenixperry/journal#readme)在日历标出写过日记的日期，[Compendium](https://github.com/pentasir/compendium#readme)让用户从热力图进入某一天。           | 月历格子同时显示条数，颜色深浅取决于当月相对数量。可切换领域和测量合并方式。页面地址保存所选日期、领域和口径，刷新后可继续查看。                                        |
| 找出尚未完成的行动 | [Kanboard 的组合搜索](https://docs.kanboard.org/v1/user/search/)支持按文字、状态和到期日筛选。                                                                                     | 「计划 → 生活项目」搜索名称、目标、里程碑或行动，可再筛选进行中、逾期、今天到期或未定日期。命中后显示整个项目，进度排除已取消行动。                                     |
| 处理收到的提醒     | [Novu Inbox](https://docs.novu.co/platform/inbox/overview)集中展示通知和偏好，[Inbox & Chill](https://github.com/brandonlucasgreen/inbox-and-chill#readme)提供已读切换和稍后处理。 | 可以组合阅读状态和提醒时间，每页 20 条。延后一小时或指定本地时间，默认填入明天 9 点。切换筛选或标记已读时保留未保存的静默设置。                                         |
| 准备下一趟行李     | [Kit Check](https://github.com/rwrife/kit-check#readme)区分备好与本次省略，[Pack Buddy](https://github.com/Steellow/pack-buddy#readme)支持清单复用和进度跟踪。                     | 从有权查看的其他旅程填入事项名称，略过无需准备项，原来的备注、标识和勾选状态留在原旅程。可先编辑草稿再加入，也可一次粘贴多行。新增时按规范化名称去重，每趟最多 200 项。 |

## 数据口径和接口

- `life.day` 传入 `include_month=true` 才返回 `month_days`。仅列出有记录的日期及条数，使用与当天明细相同的领域权限、时区和查询时间。含时刻的记录按请求时区归日，只有日期的记录保留原日。续页可省去月度统计。
- `life.day` 与 `life.memories` 可选 `domain` 和 `view`。Web 默认合并同次测量，使用 `events`。接口未传口径时沿用 `facts`。CLI 的 `life.day` 和 `life.search` 都会传递所选的 `view`。
- `life.memories` 用一次历史查询读取五年内存在的同日。每年最多返回 20 条预览记录，`days` 中的总数在截取之前计算。若某日有 31 条记录，打开该日后由 `life.day` 先取 30 条，再用 `next_cursor` 取余下 1 条。
- `notifications.list` 在分页前按 `read_state`（`read` 或 `unread`）及 `timing`（`due` 或 `later`）筛选。已延后的提醒以延后时间判定，其余按计划时间。是否静默、是否启用提醒由投递状态单独表达。切换条件后需重取第一页。
- `life.projects` 支持 `query`、`state`、`action_due` 和 `offset`。行动范围可选 `open`、`today`、`overdue` 或 `undated`，其中今天到期和逾期需要基准日期 `on`。有下一页时将 `next_offset` 传给下次查询。其他设备修改了项目顺序时，可刷新以重新分页。
- 清单进度按「已备好 ÷（待准备 + 已备好）」计算。「无需准备」可恢复到待准备。勾选会立即反馈，保存被拒绝后恢复原状态。遇到版本冲突时先重新读取最新清单再编辑。

## 升级与验证

旧版连续更新旅程清单时，当前版本可能停在 2，导致下次保存与已归档版本重复。服务升级时需应用[迁移 0082](../../server/database/migrations/0082_trip_checklist_revisions.sql)。它只把落后于或等于历史最高版本的当前版本号调到历史最高版本加一，保留事项、备注和全部快照。重复执行不会再次推进正常版本。旧版本写入逻辑仍会产生冲突，升级时应同时更新服务端代码。

- `pnpm check` 和 `pnpm test:client` 验证合同、类型、[月末切换和清单去重](../../client/web/test/calendar-and-packing.test.ts)。
- `pnpm test:full:offline` 使用一次性 PostgreSQL，覆盖[日期、权限、游标和提醒](../../server/database/test/day-memory.test.ts)、[项目筛选](../../server/database/test/managed-project-updates.test.ts)及[清单历史修复与连续保存](../../server/database/test/record-domains.test.ts)。
- `pnpm test:daily:accuracy:offline` 和 `pnpm test:daily:web:offline` 使用合成数据。[移动宽度回归](../../scripts/fixtures/recall-and-planning.mjs)包含第 31 条历史记录、静默草稿、跨页项目、清单复用和保存冲突。
