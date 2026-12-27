# 从餐单到实际入库，以及家庭管理项目的取舍

以 [Yuvomi 的采购和库存](https://github.com/ulsklyc/yuvomi/blob/main/docs/SPEC.md#pantry-pantry-v1550) 为起点，首轮查了 16 个公开项目的项目说明，随后调研了 22 个覆盖物品资产、订阅账单、周期家务、旅行轨迹、个人资料库与健康管理的公开项目。晨评、项目、阅读和提醒又分两轮补充了 9 个和 6 个参考项目。下面按用户要做的事情对照。外部项目仅作交互参考，未引入代码、服务或运行依赖，也未逐个安装试用。

最新补充见 [心愿清单、餐食模板与不适记录](wishes-templates-episodes.md)，对照 12 个公开项目，涵盖 Web 和 Android。

上一轮见 [物品持有成本、日常间隔和行程冲突](holding-cost-and-calendar.md)，包括 14 个项目与两端取舍。

此前 Web 与 Android 对照见 [库存查找、预算、次卡与训练](stock-budget-training.md)，涵盖另外 12 个公开项目和两端的验证路径。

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

| 项目                                                                  | 观察到的做法                                 | Life 的取舍                                                                                 |
| --------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------- |
| [Mise](https://github.com/durocodes/mise#readme)                      | 买完后填写各项入库量，可按常去商店路线整理   | 已做单项实际入库。货架顺序留给有明确门店的采购。                                            |
| [PlatoPlan](https://github.com/marabunta-labs/platoplan#readme)       | 同屏对照食材需求、库存和待买量               | Web 已补缺项生成入口，保留总需求与冻结缺口两种含义。                                        |
| [Meals](https://github.com/bhr-tools/Meals#readme)                    | 采购条目显示哪些菜要用到它                   | Web 已使用来源餐次和修订号，帮助判断是否还需要买。                                          |
| [Recipe → Grocery List](https://github.com/Vey87/grocery-list#readme) | 同一食材按单位分别汇总                       | 保留同名同单位的合并规则。只在有可靠换算依据时合并克和袋。                                  |
| [Smart Pantry](https://github.com/InediblePie/smart_pantry#readme)    | 导出时分开列待买与需检查库存的条目           | 后续可将「用量待核对」独立分组，减少重复购买。                                              |
| [Groly](https://github.com/peterthepeter/groly#readme)                | 离线勾选，联网后同步                         | Android 沿用本机队列。Web 离线编辑需先解决账号隔离和跨设备冲突。                            |
| [EverShelf](https://github.com/dadaloop82/EverShelf#readme)           | 能做的菜按临期食材加权，展示少量优先使用项   | 首页可从当前有效批次挑出最急的一项，直达现有「用这批食材找菜」。                            |
| [Pantry Rhythm](https://github.com/Sam-ds/pantry-rhythm#readme)       | 用真实耗尽周期估计补货时间，提前补货不算用完 | 复用[消耗品周期](../architecture/consumable-usage.md)。对用完事件不足的品类只展示已知余量。 |
| [DailyBread](https://github.com/lazaruslinux/dailybread#readme)       | 晚餐、周餐单和按门店区分的购物清单集中展示   | 今天页优先显示晚餐与该餐仍待买的项目。                                                      |
| [Kinwall](https://github.com/JohnDuprey/kinwall#readme)               | 当日安排包含出门时间与明日预览               | 出门前显示下一段行程与行李缺项。缺少可靠耗时时保留原始出发时间。                            |
| [Tribu](https://github.com/itsDNNS/tribu#readme)                      | 只读家庭看板展示下一件事与当日时间线         | 个人主页与公共屏幕分开。公共屏幕不默认展示健康、账单或原件。                                |
| [Familily](https://github.com/PierrePetite/familily#readme)           | 日历提示预约重叠                             | 仅在起止时刻和时区明确时提示，日期型待办不占用全天。                                        |
| [IntelliKeep](https://github.com/henriquekraemer/intellikeep#readme)  | 可按到期日或实际完成日重复                   | 年检按固定日推进，滤芯按实际更换日推进。现有间隔提醒能承接后者。                            |
| [OpenMaintenance](https://github.com/vtellier/OpenMaintenance#readme) | 设备退役后停止提醒并保留历史                 | 物品退回、赠送、处置后，关联维护提醒应随持有状态停用。                                      |
| [micasa](https://github.com/micasa-dev/micasa#readme)                 | 维护记录、历史供应商和报价放在一起           | 在物品详情聚合已有维修事件与真实付款，单独标示报价。                                        |
| [MaintenanceLog](https://github.com/mitch-b/MaintenanceLog#readme)    | 从家庭维护日志入手，提醒列为待做             | 先打通原物品、维护经过、票据的回看路径，复用间隔提醒。                                      |

## 扩展参考项目（厨房以外的生活领域）

下表按使用场景汇总各轮参考项目。最后一列记录 Life 自己的产品选择。

| 领域           | 项目                                                                                                                                                                                                                                            | 观察到的做法                                                                 | Life 的取舍                                                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 物品与资产     | [HomeBox](https://github.com/sysadminsmedia/homebox#readme)                                                                                                                                                                                     | 按房间/位置树管理物品，集中保修期、序列号、说明书、凭证附件与二维码标签      | 已有结构化位置与二维码；本轮补齐物品编辑器的保修/维修资料关联，并将维护事件类型中文化。                                                           |
| 物品与资产     | [LubeLogger](https://github.com/hargatin/lubelogger#readme) / [HomeLogger](https://github.com/FrancisLaboratories/homelogger#readme)                                                                                                            | 针对车辆和家电记录保养日志、间隔提醒与维修花费汇总                           | 复用物品维护事件、费用关联和间隔提醒；后续在物品详情汇总关联维修支出总额。                                                                        |
| 物品与资产     | [Koillection](https://github.com/benjaminjonard/koillection#readme)                                                                                                                                                                             | 按自定义集合整理实体与数字收藏品，支持多属性检索                             | 保持显式加入物品的轻量结构，不强制引入重型自定义字段建模。                                                                                        |
| 订阅与预算     | [Wallos](https://github.com/ellite/Wallos#readme)                                                                                                                                                                                               | 集中展示订阅与周期账单，按月/年折算固定支出并区分多币种                      | 本轮在「预算与周期事项」补上按币种汇总的月均/年计固定支出（未知金额单独计数、不当零元），并支持直接编辑、暂停和恢复周期事项。                     |
| 订阅与预算     | [Actual Budget](https://github.com/actualbudget/actual#readme)                                                                                                                                                                                  | 月度包络预算与周期交易联动，剩余额度直观可读                                 | 已有月度预算进度条与支出明细穿透；保持计划金额与真实消费分离，不因周期事项自动入账。                                                              |
| 订阅与预算     | [Firefly III](https://github.com/firefly-iii/firefly-iii#readme)                                                                                                                                                                                | 规则引擎自动归类导入流水、识别周期账单与多币种对账                           | 已有账单导入规则、周期建议与原币种账本；继续强化导入规则与周期识别复用。                                                                          |
| 周期家务与任务 | [Donetick](https://github.com/donetick/donetick#readme)                                                                                                                                                                                         | 周期家务按完成时间推进下次到期，逾期项直接展示逾期天数并支持一键打卡         | 本轮在首页「间隔提醒」显示「今天到期 / 已逾期 N 天」，支持一键「今天做了」直接写入发生记录；详情页同步展示逾期或剩余天数。                        |
| 周期家务与任务 | [Vikunja](https://github.com/go-vikunja/vikunja#readme)                                                                                                                                                                                         | 项目任务支持多条件筛选、截止日期聚焦与进度统计                               | 复用「生活项目」的到期筛选与行动进度，不额外复制复杂看板视图。                                                                                    |
| 旅行与足迹     | [AdventureLog](https://github.com/seanmorley15/AdventureLog#readme)                                                                                                                                                                             | 按天串联行程、住宿预订、清单与足迹地图                                       | 已有按天日程、预订、打包清单、主题地图与离线行程单；后续补齐跨旅程地点与花费串联。                                                                |
| 旅行与足迹     | [TREK](https://github.com/liketrek/TREK#readme)                                                                                                                                                                                                 | 行程内收纳凭证文件、行李清单与旅行预算，支持离线查看                         | 离线 HTML 行程单包含日程、预订、交通衔接和清单。旅程内按币种汇总本人关联支出。                                                                    |
| 旅行与足迹     | [Wanderer](https://github.com/open-wanderer/wanderer#readme)                                                                                                                                                                                    | 管理 GPX 轨迹并展示里程、爬升等路线指标                                      | GPX 导入后可看地图、里程和点数。到访仍需明确记录。                                                                                                |
| 旅行与足迹     | [Dawarich](https://github.com/Freika/dawarich#readme)                                                                                                                                                                                           | 私人历史位置时间线与常去地点回顾                                             | 复用独立到访记录与日历回看，避免无边界后台定位采集。                                                                                              |
| 资料与文档     | [Readeck](https://github.com/readeck/readeck#readme)                                                                                                                                                                                            | 无干扰阅读队列、高亮摘录、标签筛选与阅读进度                                 | 可按阅读状态与精确标签筛选，保留正文提取与分修订进度。                                                                                            |
| 资料与文档     | [Linkwarden](https://github.com/linkwarden/linkwarden#readme)                                                                                                                                                                                   | 网页同时保留原件与可读正文，按集合归档防止链接失效                           | 已采用固定原件 + 本地提取纯文本；保持原件只读保护与可更正修订分离。                                                                               |
| 资料与文档     | [Karakeep](https://github.com/karakeep-app/karakeep#readme)                                                                                                                                                                                     | 链接、笔记、图片统一收件箱，配合全文搜索与自动标签                           | 已有统一录入、视觉识别与全局搜索；自动识别结果保留为可更正修订。                                                                                  |
| 资料与文档     | [Paperless-ngx](https://github.com/paperless-ngx/paperless-ngx#readme)                                                                                                                                                                          | 扫描件、发票、说明书 OCR 归档与按类型/日期检索                               | 按资料日期与常用文档筛选，可关联物品凭证、说明书和保修单。                                                                                        |
| 健康与个人     | [wger](https://github.com/wger-project/wger#readme)                                                                                                                                                                                             | 训练计划、动作库、实际组数与体测趋势结合                                     | 已有居家力量动作菜单、实际组数记录与体测趋势。                                                                                                    |
| 健康与个人     | [SparkyFitness](https://github.com/CodeWithCJ/SparkyFitness#readme)                                                                                                                                                                             | 饮食、运动、睡眠、体测在同周期内联合复盘                                     | 已有 7/30/90 天至三年的健康饮食联合复盘与穿戴同步入口。                                                                                           |
| 健康与个人     | [MedTimer](https://github.com/Futsch1/medTimer#readme)                                                                                                                                                                                          | 灵活间隔提醒、依从性历史与余量跟踪                                           | 周期服药或补充剂可复用间隔提醒与消耗品周期，避免另建平行提醒体系。                                                                                |
| 健康与个人     | [Fasten Health](https://github.com/fastenhealth/fasten-onprem#readme)                                                                                                                                                                           | 个人/家庭体检报告与医疗文档时间线归档                                        | 体检与医疗文档通过资料库原件保存并与健康记录互链，不默认进入公共看板。                                                                            |
| 健康与个人     | [Monica](https://github.com/monicahq/monica#readme)                                                                                                                                                                                             | 记录亲友往来、纪念日与礼物备忘                                               | 重要纪念日可由每年周期事项承接，送礼记录关联真实购买与物品赠予事件，暂不单建重型 CRM。                                                            |
| 晨评与睡眠     | [Sleep Tracker](https://github.com/ga-142/sleep-tracker) / [JournalOS](https://github.com/djaiss/journalOS) / [Nightlio](https://github.com/shirsakm/nightlio)                                                                                  | 睡眠日记、多项每日记录和简短情绪日志                                         | 主睡眠与晨起评分按起床日对照，可只填其中一项。                                                                                                    |
| 项目与行动     | [Tududi](https://github.com/chrisvel/tududi) / [Super Productivity](https://github.com/super-productivity/super-productivity) / [PLANKA](https://github.com/plankanban/planka)                                                                  | 用项目、每日计划和看板组织任务                                               | 直接在项目内查看里程碑，添加下一步行动。                                                                                                          |
| 阅读与资料     | [Wallabag](https://github.com/wallabag/wallabag) / [Omnivore](https://github.com/omnivore-app/omnivore) / [Calibre-Web](https://github.com/janeczku/calibre-web)                                                                                | 收藏、分类、稍后阅读与电子书阅读                                             | 保留资料原件，正文支持标为读完、重设进度。                                                                                                        |
| 记录对照       | [Loop Habit Tracker](https://github.com/iSoron/uhabits) / [Track & Graph](https://github.com/SamAmco/track-and-graph)                                                                                                                           | 按时间查看历史统计与个人数据图表                                             | 同屏列出近 7 天与前 7 天，显示每个指标的记录天数。                                                                                                |
| 项目进度       | [Nextcloud Tasks](https://github.com/nextcloud/tasks)                                                                                                                                                                                           | 任务状态、截止日期和子任务                                                   | 里程碑和行动分别计算完成数，已取消项从分母排除。                                                                                                  |
| 提醒           | [Taskfern](https://github.com/riyadmondol2006/Taskfern)                                                                                                                                                                                         | 提供相对时长和次日提醒操作                                                   | 保留一小时后与自选时间，给今晚和明早明确的本地时刻。                                                                                              |
| 阅读估时       | [reading-time 的分词实现](https://github.com/ngryman/reading-time/blob/master/src/reading-time.ts) / [KOReader 的阅读统计](https://github.com/koreader/koreader/blob/master/plugins/statistics.koplugin/main.lua)                               | 前者识别中日韩文字，后者按实际阅读页数与用时计算平均值                       | Life 只用正文和已保存进度估算，未采集停留时间。                                                                                                   |
| 消耗品与补货   | [Grocy](https://github.com/grocy/grocy#readme) / [ShelfSpot](https://github.com/ogb4n/ShelfSpot#readme)                                                                                                                                         | 追踪消耗品余量百分比、补货阈值状态、预计耗尽倒计时，并支持待启用商品一键开封 | [消耗品](../../client/web/src/UseCyclePanel.tsx)补齐搜索与「建议补货 / 已耗尽」筛选、余量进度条、预计耗尽倒计时及待启用「今天开封启用」快捷按钮。 |
| 训练计划       | [openGym](https://github.com/DuarteSantos8/openGym#readme) / [Lyftr](https://github.com/Cawlumm/lyftr#readme) / [Workout.cool](https://github.com/Snouzy/workout-cool#readme) / [Endurain](https://github.com/joaovitoriasilva/endurain#readme) | 首页直接展示今日训练动作数量，休息日提示下一次排定训练与间隔天数             | [首页训练卡片](../../client/web/src/TrainingHomeCard.tsx)在训练日显示动作数，在休息日自动预告最近一次排定计划与天数。                             |

## 从持有、使用到维护

### 物品详情与维护记录

参考 HomeBox、micasa 和 LubeLogger，[物品详情](../../client/web/src/OwnedItemsPanel.tsx)把每次维修的情况、原始付款和下一次保养放在一起。

- 购买凭证、说明书、保修和维修资料可以分别关联多份，合计最多 20 份。只在点击「添加关联资料」后读取候选。每份资料固定到所选版本，修改位置、期限或名称时不重写资料关联。
- 维护、维修可以选用已有的已确认支出，不新增账目。详情按币种列出关联支出原额，同一物品多次关联同一笔只计一次。作废或改成收入后不再计入，退款不冲减。多个物品共用同一付款时，各物品会分别显示原额，不能将物品小计直接相加当作总账。
- 未关联费用或无权读取时不显示金额。维护说明和原有历史仍可查看。物品详情同时列出绑定的维护提醒，包括下次日期、逾期或暂停状态。

### 提醒的归属与打卡

参考 OpenMaintenance、Donetick 和 IntelliKeep，[间隔记录查询](../../server/database/src/interval-events.ts)分别回答「上次做了什么」和「当前给哪件物品提醒」。

- 上次日期取截至查询日最新的有效记录。关联对象由最近一条可读、有效的明确来源决定。手工打卡只推进日期，新的物品事件或次卡核销可以替换来源。作废的核销和未来记录不参与判断。
- 退货、赠予、处置或遗失暂停提醒，恢复持有后重新按上次实际日期计算。例如 10 月 1 日关联保养，5 日手动再做一次，10 日处置，提醒暂停。恢复持有后按 5 日加 30 天计算，下次为 11 月 4 日。
- [首页及详情](../../client/web/src/IntervalEvents.tsx)只对到期事项提供「今天做了」。提交 `expected_due_on` 后，服务端锁定事项并重新核对到期日，两台设备同时操作也只登记一次。普通手工记录允许同日多次。按物品查询额外要求物品读取权限。

### 周期计划与固定支出

参考 Wallos 与 Actual Budget，[周期计划](../../client/web/src/MoneyPlanningPanel.tsx)区分三种用途。

| 查看内容         | 计算范围                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| 当前固定支出估算 | 所有启用计划，独立于所选月份与明细分页。按币种分组，年计为月付合计乘 12 再加年付合计。月均为年计除以 12。 |
| 当月安排         | 下次日期或原定期次落在所选月份的计划。延后日期、跳过或已处理状态单列。                                    |
| 实际支出         | 以账本确认的付款为准。新建、暂停、恢复计划和处理期次都不会记账。                                          |

[服务端汇总](../../server/kernel/src/recurrence.ts)复用排期规则解析，以百万分之一为单位合计，最后再舍入。未知金额单列，已知金额的季付、隔年、周付等归入其他频率。估算不预测跳期或缺失日期。旧服务未提供汇总时，Web 明示仅覆盖当月已加载计划。

改名、改金额、暂停与恢复保留原有间隔、月末规则、锚点、时区和当地时刻。若需要更改后续节奏，在编辑时选择重新排期。结束时填写真实结束日。当前写入合同只接受人民币，其他币种保留只读展示。

### 次卡与到期日

[次卡查询](../../server/database/src/service-cards.ts)先按卡片时区、有效核销次数和状态筛选，再分页。全部、可使用、30 天内到期、已用完或过期关闭共用同一查询。临期含到期当天和第 30 天，余额耗尽或关闭的卡不进入临期列表。Web 与 Android 根据返回的 `as_of` 和卡片时区展示剩余天数。

相关回归覆盖[提醒归属和并发](../../server/database/test/interval-events.test.ts)、[跨月汇总和维修费用权限](../../server/database/test/planning-and-reading.test.ts)、[次卡分页](../../server/database/test/service-cards.test.ts)、[金额精度](../../server/kernel/test/planning-health.test.ts)与[浏览器操作](../../scripts/test-daily-workspaces-offline.mjs)。

## 资料检索和旅行回顾

- 在[资料库](../../client/web/src/LibraryPanel.tsx)选择「发票」「合同」「体检报告」或「说明书」，可叠加标签和资料日期。`library.records` 的 `document_kind` 匹配标题或分类包含该词、或标签等于该词的资料。`tag` 精确匹配当前版本的标签，区分大小写。`document_from` 和 `document_to` 包含首尾两天，缺少资料日期的记录不参与日期筛选。条件变化时从第一页重查。
- 在[旅行](../../client/web/src/TravelPanel.tsx)选定旅程后，`travel.workspace` 按币种列出本人已确认的支出原额和笔数。直接关联和有效预订票价指向同一笔时只计一次。汇总不换汇、不抵扣退款。无账目读取权限时省略 `trip_spending`。
- GPX 展示点数和按球面距离计算的里程。新导入保留分段标记，地图和距离均跳过段间空隙。旧记录若已丢失分段信息，按连续点列估算。轨迹不会生成到访。

## 今晚做什么

Web 与 Android 在餐单内提供「今晚做什么」。`life.kitchen_day` 按备餐日期读取全部启用的餐单，晚餐优先。每道菜独立试算，全天合并同名同单位需求后只计算一次库存。例如两道菜各需 50 克，只有一批 80 克时，单做任一道都够，全天还缺 20 克。到期当天和未标到期日的批次可用。没有匹配批次时显示库存未知，明确记为零的批次才按零计算。

### 实际用量和撤销

参考 [Yuvomi 的食谱扣减](https://github.com/ulsklyc/yuvomi/blob/main/server/services/pantry-take.js)，用餐单保存的食谱快照预填用量，临期批次优先。实际做完后再展开「按实际用量扣库存」，可以逐批修改，留空或填零跳过该批。当天或过去的餐次可提交一次，提交后整餐移出待备清单。若漏填，先撤销再重新填写。

`life.recipe_stock` 在同一事务内检查餐单和批次版本、归属、有效期、单位与余量。任一批次不符时整笔不扣。撤销按原记录逐批加回，其他餐次的扣减仍然有效。后续已手工盘点的批次需要人工核对，禁止自动加回。入库、扣减和撤销均不生成摄入或账目。

### 估算还要花多少钱

有购买与账目读取权限时，已知缺口按截至备餐日最近一笔[可比历史单价](review-prices-search-2026-12-12.md)估算。重量、容量可按标准单位换算，按件的只匹配件。保留订单、商户、日期、实付或标价口径与币种。缺少可比价或数量未知的项目单列。各币种分别用当月总预算减去已确认支出原额和可估部分，没有总预算时只展示估价。

### 升级与回归

在 0085 之后应用[迁移 0086](../../server/database/migrations/0086_recipe_stock.sql)。[回滚](../../server/database/migrations/down/0086_recipe_stock.sql)会删除扣减记录与修订关联，保留当前库存数量，已扣用量将无法通过记录撤销。

[数据库用例](../../server/database/test/household-day.test.ts)与[浏览器流程](../../scripts/test-daily-workspaces-offline.mjs)覆盖上述功能。Android 的 LifeKitchenDayTest 覆盖实际用量与估算展示。

## 晨评、项目、阅读与提醒的交互优化

### 看过去两周的晨起状态

[晨评](../../client/web/src/MorningCheckinPanel.tsx)和 Android「晨起恢复」按所选时区的起床日统计。以截至日为第 0 天，近 7 天为第 0 至 6 天，前 7 天为第 7 至 13 天。两周平均直接汇总有效记录。例如近 7 天只有一次精力 0 分，前 7 天两次分别为 6 和 9 分，两周平均是 5.0 分。睡眠时长、精力和睡眠质量分别统计，空白和只写备注的日期不会拉低评分。

### 在当前项目添加行动

[生活项目](../../client/web/src/LifeProjectPanel.tsx)按未取消的里程碑、行动分别显示进度。待完成项按日历日计算期限，完成或取消后只保留原日期。Web 在进行中项目点「添加到此项目」，表单会选中该项目并聚焦「下一步」。只有行动写权限时也能使用。Android 的项目详情和编辑页都显示到期提示。

### 估算还要读多久

[阅读器](../../client/web/src/LibraryPanel.tsx)按每分钟 350 个中日韩文字、200 个其他语种单词估算，词内允许撇号与连接符。两种速度都是界面默认值。先按未取整的总时长乘以未读比例，再向上取整为分钟。正文为空或只有标点时隐藏估算。只有当前修订已保存的进度参与剩余时间计算。

`library.set_reading_state` 仍只保存一条最近位置。重设为在读 0% 后仍属于「在读」。保存失败时保留原状态，可重新读取。服务端在写入时比较修订号，防止旧设备的延迟写入覆盖新修订的进度。同一修订仍能回退或重读，按最后一次成功写入为准。

### 延后提醒

[提醒与静默](../../client/web/src/NotificationPanel.tsx)及 Android 收件箱支持「今晚 20:00」和「明天 09:00」。按设备时区计算，20 点整起隐藏今晚选项。次日九点按当地日历换算，跨夏令时仍保持上午九点。「一小时后」始终增加 60 分钟。快捷操作只改收件箱提醒，原事项日期不变。

### 验证入口

[日期与估时单测](../../client/web/test/household-helpers.test.ts)、[阅读版本冲突](../../server/database/test/planning-and-reading.test.ts)和浏览器用例覆盖[晨评](../../scripts/test-wellness-offline.mjs)、[阅读进度](../../scripts/test-daily-accuracy-offline.mjs)、[项目权限和提醒](../../scripts/test-personal-records-offline.mjs)。Android 对应 Shadow App 的 `LifeDailyInteractionTest`。本轮沿用原有接口和数据表。

## 消耗品补货、训练预告与消费统计优化

### 参考项目和取舍

- [InvenTree 的最低库存](https://docs.inventree.org/en/stable/part/)把低库存标记放在库存管理界面。Life 让未订阅通知的批次也能进入补货清单，手动消耗与饮食匹配使用同一套余额规则。开启通知是单独的选择。
- [wger 的训练排期](https://wger.readthedocs.io/en/stable/manual/routines.html)区分训练日和安排顺序，[Liftlog](https://github.com/DanielInacio-code/Liftlog)侧重实际训练记录。Life 首页按排期查当日主题，训练记录显式关联计划后才标记该计划已记录。老计划缺少菜单时只显示计划名称。
- [Actual Budget 的报表](https://actualbudget.org/docs/reports/)通过日期区间和筛选条件控制报表。Life 将所选币种同时用于金额汇总和排行榜请求。筛选后缺少该币种时提示切换，保留原选择。毛支出、退款和净额按币种独立合计，不做换算。

### 首页和工作台

- `life.daily_attention` 按读取权限返回各类计数。补货、30 天内到期且有余次的次卡、7 天内退货或 30 天内保修截止的物品，合并展示最急的两条直达链接。同一物品同时临期按较早期限展示一次。训练卡列出当日全部计划，休息日预告下一个训练日。
- [消耗品列表](../../server/database/src/use-cycle-query.ts)在服务端按名称、备注和状态筛选，汇总全部有效用量后按余额筛选，最后分页。直达批次按编号读取。开封与倒计时按批次时区计算，正余量不足百分之一时显示「剩余 < 1%」。
- [消费统计](../../client/web/src/ConsumptionStatsPanel.tsx)切换筛选时取消旧请求。没有账目读取权限时隐藏金额。Android 与 Web 共用批次、首页和统计查询，开封沿用原有版本检查和命令回执。

### 回归入口

[数据库回归](../../server/database/test/use-cycle-replenishment-regression.test.ts)覆盖手动补货提醒、过滤顺序、权限隔离和训练关联。[日常工作台](../../scripts/test-daily-workspaces-offline.mjs)覆盖超出首页的批次、跨时区启用、低余量及多计划训练。[消费统计](../../scripts/test-consumption-web-offline.mjs)校验币种提示、请求参数和金额明细。

## 日常交互复查

[六条日常路径与 12 个参考项目](daily-interactions.md)整理按日查安排、晨评补记、采购缺口、包装比价、行李清单与篇内查找的操作和验证入口。
