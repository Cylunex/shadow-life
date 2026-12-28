# Rebuild status

## 2026-12-28 · 工作日晚间外卖提醒

- Android 本机判断选餐、购物车和确认订单，Life 提供本人偏好和有效晚餐记录标志。见[外卖提醒设置与边界](../guides/android-capture-suite.md#工作日晚间外卖提醒)。
- 升级前应用迁移 `0093_takeout_reminders.sql`。规则独立于采集保留策略，默认关闭。

## 2026-12-27 · 分次摄入、长订单与部分退款

- 同一采购可关联多次摄入。金额沿用原付款，显式消耗可同步扣减采购批次。升级前需应用数据库迁移 `0091_intake_consumable_links.sql`。
- 长截图按批次回读整单与缺段。支付宝原单上的累计退款保留为核对信息。详见[分次摄入与订单核对](../guides/purchase-consumption.md)。

## 2026-12-12 · 旅行地图与日常查询

- [Web 旅行地图](../guides/travel-maps.md)优先使用高德，Google 作为备用。两家都不可用时保留离线坐标预览。
- 资料列表只传摘要，编辑期间暂停轮询。日视图补全餐次关联的已有消费。周期提醒跟随期次实际生效时间，保留收件箱里的手动延后和忽略状态。

## 2026-12-12 · 复盘对照、订单比价和记录查找

- 复盘可按日期和领域翻页、对照上一期和历史修订、回到来源。收支天数跨币种去重，资料纳入本期阅读进度更新。
- 常购价可按原单名称查询，分币种、单位和行价口径对照最近价、最低价及更早订单的中位价。全局搜索支持键盘打开、快捷日期和命中摘要。
- 见[参考项目、统计口径与验证入口](../research/review-prices-search-2026-12-12.md)。

## 2026-12-12 · 记录月历、提醒和行前准备

- 「今天」可打开记录月历，按领域查看每日条数和往年同日的全部来源。提醒支持翻页、已读和时间筛选以及自定义延后。
- 生活项目支持按行动期限和关键词跨页检索。旅程清单支持复用名称、批量加入、跳过和恢复。迁移 0082 修复部分清单的当前版本号与历史版本冲突。
- 见[八个参考项目、查询参数与升级说明](../research/recall-and-planning-2026-12-12.md)。

## 2026-12-12 · 日程、清单和阅读

- 今天页可查看前后七天的待办，预算可按月份、币种和分类查看支出。物品按位置、期限跨页检索，资料按当前修订筛选阅读状态。
- 库存按批次翻页，普通购物清单按全部有效库存显示缺口。迁移 0081 区分需求总量和已扣库存的缺口，保留旧清单原数量。
- 见[参考项目、升级说明与验证入口](../research/planning-and-library-2026-12-12.md)及[日常记录与周期提醒](../research/daily-accuracy-2026-12-12.md)。

## 2026-12-12 · 移动端源码归属

- 本仓移除独立 Android 工程和依赖该工程的本地验收脚本。Web、CLI、个人记录清单、服务端设备接口和共享合同保留。
- 日常移动端维护与旧设备交接见 [Shadow App](https://github.com/Cylunex/shadow-app/blob/main/docs/life-replacement.md)。历史验收记录中的 Android 构建和脚本命令适用于[移除前的版本](https://github.com/Cylunex/shadow-life/tree/e4cda94a7a9c24e454e0edf7ce187fdb18255a39)。

## 2026-11-24 · 记账规则与健康同步

- 直接支出、消费采集和账单补记共用商户分类。先保留本次明确分类，再读商户规则和别名，缺规则时只复用多笔一致的有效历史。Life skill 可按商户读写规则和回读版本。
- 饮食复盘读取有效的量化健康目标，分别展示目标体重、每周体重变化和每日热量。Web 计划可设置这些目标，兼容现存饮食意向。热量合计显示缺值数。
- 三星设备按内容跳过未变化的聚合。重复分页令牌会触发该类重试。健康原始写入的无变化命令保留可重放回执，已交付超过 30 天的健康原始事件由 Worker 分批清理。

## 2026-11-20 · 跨端查看与账单核对

- Web 健康可按日查看活动、称重、睡眠和训练，沿同一日期跳到饮食。身体趋势可按 7、30、90 天查看并打开对应复盘。睡眠、GPS 轨迹、心率与速度使用服务端已校验的设备归档。
- Web 消费改用服务端完整月汇总。币种、分类、交易日期和搜索条件随明细链接保留。流水月历只打开有实际资金记录的条目，月度消费列表仍可查看未付款购买。
- Android 与 Web 可选择 UTF-8 的 CSV、JSON 或 Markdown 账单生成候选。批量核对须先选择并确认无重复、无缺字段的普通收支，逐笔按原修订入账并显示结果。Android 同时补齐原币流水、换算快照和共同费用状态入口。
- Android 录音回听从原始 PCM 获取波形，按播放时间高亮当时的转写。原声可用时可定位到毫秒并保存指定片段，音频读取沿用已授权原件接口。

## 2026-11-20 · 同日查看与设备记录图表

- Android 健康与饮食可按同日往返，身体趋势可带着所选周期打开联合复盘。七天活动与睡眠图支持按日查看。
- 健康详情按记录身份与版本读取三星归档的逐段睡眠、来源评分、运动轨迹、心率与速度。详情查询只返回绘图字段。
- 饮食支持热量来源和本周摄入下钻。消费月历可打开当日原币种流水，账单候选与批次支持返回已选上下文。交互见[页面设计](../architecture/mobile-page-design-2026-11-20.md)。

## 2026-11-20 · Android 展示与来源下钻

- 身体趋势点可以展开当日多次测量。睡眠详情对齐对应日期的晨评，力量训练展示真实完成组和此前同动作的记录。体检按同名同单位查询，并能打开原报告页。
- 饮食按可见周读取餐次标记。营养汇总可点开各食物的贡献，餐照按来源角色展示。联合复盘按日期选择并对比两期的有效样本。
- 消费使用服务端按月份和原币种计算的已确认汇总。日小计、分类、退款和商家排行可打开对应明细。账单按原因展示待处理候选，保留来源账号、批次、原始行和逐项差异。
- 记录筛选、任意周日程、物品及容器搜索、资料分类和原件预览沿用已有权限与读取合同。Android Life 助手可带记录版本创建上下文，提交结果可打开回执中的对象。

## 2026-11-20 · 健康、饮食与消费页面改版

- Android 更新生活与模块导航、三个核心首屏、快记、餐次编辑及单笔账单核对。Web 新增按日期的饮食日记与实吃份量更正，消费核对保留月份和批次。
- 购买来源可连接持有物品、消耗品或库存批次。并发重复转入复用原有对象，库存保留购买来源。新增迁移 `0070_food_stock_purchase_source.sql`。
- 本机回归范围和真机验收边界见[页面改版交付](mobile-page-delivery-2026-11-20.md)。

## 2026-11-18 · 生活记录、订单采集与助手协同

- Web 和 Android 可从路线、回顾、旅行小记、容器、检验、不适发作和食品列表直接打开关联的记录操作。售后可点购买行建档，点候选退款填写分配额；录音可按时长选段；线下时间线的未覆盖区间可点开补记。手工补记沿用时间并集，设备未观察的部分显示为覆盖未知。
- Android 数值和布尔筛选按查询参数序列化。长图在超限时先尝试降低 JPEG 质量；闪购、饿了么和京东在原生文字能确认是订单详情时走文字采集，其他页面沿用截图。共用合同接收 `jd`，服务端对实付、下单时间及商家保留独立证据。
- 餐次可通过 `life.record_meal.existing_consumption` 在同一事务复用确认支出、关联已上传的原图并保存实际餐次。付款的当前修订、所属主体和同日同餐次的已有关系在事务内校验。
- 餐次、消费和旅行查询分模块维护；补齐档口价、健康日结及订阅游标的 Drizzle 定义。变化流批量核对引用，后台分批清理早于 30 天且所有活跃订阅已确认的变更，保留各主体的最新水位。
- 本轮使用合成订单与本地隔离数据验证。真实第三方 App 布局需对应版本的原生节点样本。

## 2026-11-09：订单无障碍、美团适配与可控长图

- 修复微信商户标题受导航及交易服务节点干扰，旧 OCR 订单号重复拼接和总额矛盾不再当作确定字段。
- 美团订单按无障碍节点解析元数据、商品、费用和合计，处理分离金额节点、优惠配送、零元选项及红包前商品标价，截断推荐商品。
- 移除手机 OCR；其他来源使用可控长截图，浮条提供下一屏、完成保存和取消。识图可交给 Losna、默认／指定 LLM，或仅保存后手动处理，图片路径不回退本地 OCR。
- 公共合同、Android 生成物和视觉 Worker 同步更新；无新增迁移。验证与发布边界见[交付说明](order-capture-native-and-llm-2026-11-09.md)。

## 2026-11-06：外卖无障碍文字与重复采集归组

- Android 2.1.46（68）逐屏并用无障碍文字与 OCR，优先可信位置的节点文字，保留 OCR 补漏及截图原件。首页接入外卖文字查看。
- 服务端返回来源所属订单 ID；首页同一订单合并材料，订单观察选取完整快照，保留金额、时间及退款冲突。两次采集不累加商品或新增付款。
- 新增原生文字、首页归组、快照优选与旧冲突重新解析回归；`pnpm check`、完整隔离回归 530/530、Android 应用单测 139 项与 data 单测 3 项及 lint 通过；实际发布记录见工作区运维回执。用户在用手机的第三方节点读取仍需安装验证。

## 2026-11-06：外卖采集滑动方向修正

- 删除开始采集前最多十次向下拖动的强制回顶；用户先回订单顶部，采集直接从当前页向上滑动，读取下方内容。
- 用正文文字与位置判断停滞，避免状态栏时钟、OCR 顺序及轻微抖动影响；允许末屏小幅滚动对齐。
- Android 2.1.45（67），新增手势方向、静止正文和末屏短距离回归；签名包与清理记录在工作区运维回执。服务端无需变更，未操作用户手机。

## 2026-11-06：外卖详情首屏误判修正

- 用户反馈确认摇动进入外卖分支，但被首屏页面识别拦截；并非已确认的传感器或服务故障。
- 独立外卖应用不再依赖平台字样同时可见；兼容标题拆行、费用区域和订单信息区域，使用可见无障碍文字补充页面判断，仍过滤订单列表、菜单和支付成功页。
- Android 2.1.44（66）合入启用与开始采集提示；本次仅 Android 修复包，服务端无变更。测试和发布记录见工作区运维回执，用户在用手机仍需安装后验证。

## 2026-11-06：外卖摇一摇启用提示

- 用户确认已安装 2.1.43，但尚未开启闪购独立开关；当前版本可在订单设置选择应用并开启，无需重装。
- 设置页补充逐应用启用说明；已有监听运行时，在未启用的外卖应用摇动显示设置入口，开始采集立即反馈并等待提示消失后截图。
- Android 编译与 Debug lint 验证；本轮提示改动仅提交源码，未重新打包或部署，未操作在用手机。

## 2026-11-06：外卖长截图采集

- Android 2.1.43（65）接入摇一摇滚动采集、分享长图分段本地 OCR、商品与费用展示。
- 外卖材料不新增付款；完整证据可只读归组已有消费，付款自动识别和摇一摇材料沿用既有归组。
- 实现与验证边界见[交付记录](takeout-long-capture-2026-11-06.md)。实际发布、签名 APK 与版本清理记录在工作区运维回执。

## 2026-11-06：付款材料归组与闪购长订单设计

- 无交易号的支付成功页在同账号/设备、金额、付款方式及窄时间窗口唯一对应时，只读归组到既有消费；首页合并展示材料数，原件与交易身份保持独立。
- 整理淘宝闪购长页商品、费用、优惠、订单身份与跨屏采集方案；自动滚动和分段 OCR 尚未接入。
- 完整检查、隔离回归 523/523、Android 编译／121 项应用单测／lint 通过；四份指定材料只读回放归为两笔消费。见[交付范围](payment-material-grouping-2026-11-06.md)。未部署或打包。

## 2026-11-06：账单解析与核对经验

- 修复人民币金额及退款注记解析、京东退款方向、文件内跨分片去重和非现金明细处理，细分退款异常原因。
- 全量检查、完整隔离回归 519/519 与 skill 校验通过。
- Life operator skill 补充历史账单核对、断点恢复与任务收尾流程；[范围与验证](bill-reconciliation-2026-11-06.md)。未部署、重导生产账单或构建 APK。

## 2026-11-06：支付宝标题前置账单识别

- 支出金额改按账单标题位置识别，兼容前置导航节点，继续拦截详情字段中的金额、冲突与非付款证据。
- 内核与隔离数据库采集回归 128 项、类型与边界检查通过；[问题与验证范围](alipay-heading-capture-2026-11-06.md)。未部署或补记生产账目。

## 2026-11-06：摇一摇监听恢复

- 增加传感器断流自动重注册、积压数据过滤与服务重连／解绑清理。
- Android 编译、118 项应用单测、lint（无错误）及模块依赖边界通过；[范围与验证边界](shake-listener-recovery-2026-11-06.md)。未打包或安装手机。

## 2026-11-05：生活首页与模块导航

- Android 生活首页固定为“常用 → 最近记录／消息 → 我的卡片”，保留原卡片排序、隐藏、紧凑显示和称重接收。
- 接入七模块切换、领域底部导航与服务中心；独立保存模块页面状态，服务入口可直达指定栏目。
- Android 编译、111 项应用单元测试、lint（无错误）及模块依赖边界检查通过。
- 实现范围、验证与真机边界见[交付记录](life-module-navigation-2026-11-05.md)。未部署或打包安装。

## 2026-11-05：付款后自动识别与花有谱源码对照

- 增加按账号与应用独立启停的付款成功页识别，支持微信／支付宝及显式选择的第三方支付结果；页面重读有界，读取内容描述和深层节点，过滤认证及不完整页面。
- 支付平台账号上下文贯穿加密队列、共同合同、服务端关联和导出恢复；跨来源沿用同一交易身份，缺失材料不虚构付款时间和消费，恢复不触发入账。新增迁移 0054。
- `pnpm check`、完整隔离回归 507/507、Android 编译／105 项应用单测／lint 通过。
- 范围、参考取舍与真机验证边界见[源码对照记录](../research/huayoupu-ledger-review-2026-11-05.md)，开关使用见[操作指南](../guides/android-capture-suite.md#付款后自动识别)。本轮未部署服务、构建 APK 或安装手机。

## 2026-11-05：摇一摇直接记为消费与历史补录

- 主动摇一摇显式提交消费意图，与后台自动采集规则分离；同交易并发、重试和文件导入统一去重。
- 修复支付宝支出与平台订单号、微信零钱中文时间及人民币通道识别；旧材料按原 ID 补录，首页回读实际消费关联。
- Android 2.1.38（60）；[实现与验证](shake-expense-accounting-2026-11-05.md)。实际部署、补录与手机验收留在工作区运维回执。

## 2026-11-05：首页、消费与体脂秤真机反馈修复

- 修复消费长标题使整页读取失败；首页和消费优先展示实际状态，采集结果前移、规则折叠。
- 体脂秤增加取消接收；最近信息默认两条、自动读取至少间隔一分钟，滚动保留读取结果。
- 完整隔离回归 496/496、Android 编译／110 项单测／lint 通过；[交付范围与验证边界](home-money-device-fixes-2026-11-05.md)。未部署或打包安装。

## 2026-11-05：首页采集与最近信息

- 「采集与回顾」改为普通首页卡片，默认置底，支持排序和隐藏。
- 新增「最近信息」，展示摇一摇同步进度、采集原文或实际入账结果，并可直达对应详情与采集订单。
- Android 编译、97 项单测、lint 与模块边界通过；[交付范围与验证边界](home-recent-capture-2026-11-05.md)。未打包安装。

## 2026-11-05：消费、账单与饮食关联

- 两端统一消费查看路径，前移账单待处理与最近明细；Android 采集订单可直达已入账消费。
- 展示付款、购买、餐次及来源，支持关联已有餐次；修复反向关联、来源遗漏及无付款购买查看。
- 完整隔离回归 495/495、Web 构建与桌面／390px 浏览器、Android 编译／88 项单测／lint 通过。
- [交付范围与验证边界](consumption-bill-chain-2026-11-05.md)。未部署服务或构建 APK。

## 2026-11-03：日常体验与功能入口落地

- Android 接入按日完整餐次、最近餐次复制、独立食材工具、联合复盘、训练执行页和同动作历史参照。
- 两端改进功能查找、返回、异步结果隔离和键盘操作。
- 实现范围、验证结果与待完成项见[交付记录](experience-refresh-2026-11-03.md)。

## 2026-11-03：Agent skill 与消费饮食关联

- Agent 默认改用 skill/CLI，复用共同 HTTP、媒体、权限与回执实现；旧 MCP 仅保留显式兼容。
- 修正消费饮食关联回执的固定版本，Losna 补齐能力与实际关联回读。
- [交付范围与验证](agent-skill-2026-11-03.md)。未部署或切换线上配置。

## 2026-10-31：事件记录与纯黑分类详情

- Android 2.1.32（54）：同次称重归组、事件／全部数据切换、分类详情和纯黑多彩主题；Web 同步更新。
- 兼容、测试和设备验收边界见[交付记录](event-details-2026-10-31.md)。

## 2026-10-30：Android 整体体验落地与打包

- Android 2.1.31（53）：补齐首页拖动、置顶与紧凑卡片、加密草稿、计划三分区、可点选趋势、资料原件和本餐食物更正；保留称重卡与健康绿色。
- 79 项应用与 12 项设备单测、Android 编译及 lint、客户端全检查与 138 项回归通过；使用 Android 35 合成页面完成模拟器验收。
- [完整交付范围与验收边界](android-experience-complete-2026-10-30.md)。沿用原签名打包，本机保留两套有效 APK；未部署服务端，Losna 后续接入。

## 2026-10-30：Android 页面与交互改版

- 统一暖白／石墨黑与雾蓝主题，健康保留原有绿色；调整首页卡片、四个根页面、详情、更正、训练、旅程与采集设置。
- 区分快速记录与助手，增加日期和搜索选择器、未保存返回保护，整理消费管理和采集入口。
- Android 编译、72 项应用／12 项设备单测与 debug lint 通过；[交付范围与真机验收边界](android-experience-refresh-2026-10-30.md)。未部署或生成 APK，Losna 后续接入。

## 2026-10-30：Android 采集完整功能

- 2.1.30（52）：本机转写／OCR、活动分类与项目投入、目标、全来源检索、导出恢复、同步和处理控制及可选保留策略接入现有安卓端与共同 API。
- 迁移 0053；完整隔离回归 479 项、Android 84 项单测及发布 lint 通过。主力设备 24 小时资源实测仍待实际使用验证。
- 见[完整交付记录](android-capture-complete-2026-10-30.md)及[操作指南](../guides/android-capture-suite.md)。部署与签名回执留在仓库外运维目录。

## 2026-10-30：Android 录音、地点、订单关联、分层回顾与快捷截图

- 接入加密分段录音、转写 Worker、回听与更正、停留检测和中断恢复；补齐共同合同、API 和数据库迁移 0052。
- 订单按主体／平台／账号的强身份关联，选择性自动记账复用账单导入和 Ledger 围栏；金额或币种冲突不覆盖账目。
- 分层材料回顾支持后台更新、来源回溯和失效隐藏；增加“截图到 Life”快捷磁贴及截图原件／页面文字的一次收录。
- 完整隔离回归 **473/473**、全量检查、Android 编译与应用 **72**／设备层 **12** 项单测；配置与边界见[执行记录](android-life-capture-2026-10-30.md)、[使用说明](../guides/android-capture-suite.md)和[参考项目](../research/android-capture-shortcuts-2026-10-30.md)。未部署、打包 APK、调用真实模型或做真机耗电验收。

## 2026-10-30：Android 采集材料归档、删除与订单字段

- 接入幂等资料归档、清除采集内容与防重传删除标记；Android 提供归档、内联删除与订单字段查看。
- 订单金额、实付、退款、时间和状态仅作有缺失／冲突提示的字段观察，不自动入账。
- 完整隔离回归 **460/460**、全量检查、Android 编译及应用／设备层测试通过；[范围与后续](android-life-capture-2026-10-30.md)。未部署或打包 APK。

## 2026-10-30：Android 活动采集基础

- 新增应用使用、可选指定应用屏幕文字和手动活动，复用加密队列与共同 Executor；服务端提供幂等批量写入和按日查询。
- 完整隔离回归 **457/457**、`pnpm check`、Android 编译、应用 **72** 项和设备层 **8** 项单测通过；尚未真机验收、部署或构建 APK。
- 本批为[采集基础](android-life-capture-2026-10-30.md)，完整设计中的订单整理、录音、地点与回顾仍继续实现。

## 2026-10-28：旅行预订与住宿按日查看

- Web 每日行程接入预订、续住、退房、跨夜结束与未定时间，支持全部预订视图和范围外日期；新增预订保留用户选择的候补等状态及班次/座位。
- 在线/离线共用归日规则，仅已确认住宿计入当晚；详情与 Bundle 排除作废预订，保留取消事实、成员隐私与修订历史。
- 完整隔离回归最终 **454/454**、`pnpm check`、Web 构建通过；真实 API 浏览器回归覆盖新增、失败重试、旅程切换、1440/390px 布局及离线下载。
- 见 [交付与验证边界](travel-reservations-2026-10-28.md) 和 [参考项目取舍](../research/travel-reservations-2026-10-28.md)。本轮不部署、不构建 APK、不改 Losna 或已合并旧仓库。

## 2026-10-27：账目局部更正保留既有字段

- `money.correct_entry` 保留省略的可选字段，新增显式 `clear_fields`；旧输入规范化和命令重试兼容，保留原版本与退款、外币约束。
- kernel 校验更正后日期与保留时间的一致性；Web / Android 显式表达删空，并按付款自身事实编辑。
- 完整隔离 PostgreSQL 回归 **450/450**、`pnpm check`、Web 构建通过；Android Kotlin 编译与 **72** 项应用单元测试通过。
- [语义与兼容边界](../architecture/money-corrections.md)。历史真实数据另在仓库外只读核查，本轮不恢复真实账目、不部署或构建 APK。

## 2026-10-25：MCP 服务端归属与发布准备

- MCP 移入 `server/mcp/`；同步测试发现、workspace 链接和接入文档，保留仅经 HTTP 执行业务的依赖边界。
- 修复测试连接池关闭与删库之间的竞态；完整隔离回归 **435/435**、服务端 **344/344**、客户端 **132/132** 通过。
- Android **2.1.29（51）** 编译、70 项单测、release lint、原签名打包和包内容验证通过。
- 见 [实现与验证记录](mcp-server-release-2026-10-25.md)；实际部署、配置切换、备份及产物轮换由仓库外运维回执记录。

## 2026-10-25：单仓服务端与客户端拆分

- 按职责组织为 `server/`、`client/`、`shared/`，保留包名、依赖版本与单一 workspace/lockfile。
- 增加分侧开发、检查与测试入口；补齐代码依赖边界、共享合同生成范围和完整跨端测试发现。
- 完整隔离回归 **433/433**、服务端隔离回归 **307/307**、客户端 **147/147** 通过；Android 编译与 **70** 项单测、Web 构建和全量类型检查通过。
- 见 [目录与开发入口](../architecture/server-client-layout.md) 和 [交付记录](server-client-layout-2026-10-25.md)。未部署或构建 APK；后续 Agent 工作仍交由 Losna。

## 2026-10-25：定期账单导入与数据接口

- 对照用户指定食记/Personal-Bill及另外五个项目，完善美团、京东、淘宝等文本账单解析、退款事实与来源保留。
- 增加平台/账号范围内跨批次与并发防重、旧 Life/旧 Ledger 导入衔接、批次历史分页和完整月度统计。
- 修复已删除餐次进入营养统计及空餐误报宏量完整度；本轮仅数据与接口，Agent 编排留给 Losna。
- 完整隔离回归 **427/427**、合同/边界/类型及包测试通过。见 [交付记录](data-imports-2026-10-25.md) 与 [接口说明](../guides/recurring-bill-imports.md)。未部署、导入生产账单或构建 APK。

## 2026-10-23：Android 后台刷新与阅读连续性

- 同资源刷新保留内容；后台更新只影响相关领域，列表与详情保留阅读快照并提示新内容。
- 返回列表保留分页与查询，分页阻止重复请求；修正页签恢复、旅行地图回顶、回忆空状态及搜索重试条件。
- Android 编译与 70 个 app 单测通过（新增 9 个回归），`pnpm check` 通过。
- [修复与验证范围](android-reading-continuity-2026-10-23.md)。未做设备 UI 验收、部署或构建 APK。

## 2026-10-23：健康、饮食与 Agent 联合复盘

- 核对 15 个相关项目，其中 10 个创建于 2026 年；记录许可、维护时间和设计阶段边界。
- 新增共同只读 `life.wellness_review`，联合营养、体重、主睡眠和实际训练，支持 7/30/90 天及前期对照、逐项覆盖和来源。
- Web 健康/食品工作区新增复盘；首页营养修正食用比例和零热量缺项口径；Agent 工作流衔接来源、明确目标、库存与计划。
- 合同/边界/类型通过；完整隔离回归 394/394、离线 Agent 19/19、桌面/390px 浏览器与 Web 构建通过。
- [交付证据](health-nutrition-review-2026-10-23.md)、[研究与后续方向](../research/health-nutrition-agent-2026-10-23.md)。未部署、更新线上 Gateway 或构建 APK；Android 新页面未纳入本轮。

## 2026-10-22：原生生活工作台与 Agent 检索

- 新增 11 个此前未列入研究的参考项目，其中 4 个创建于 2026 年；核对 README、创建/推送时间和许可，见 [参考与后续方向](../research/native-agent-reference-2026-10-22.md)。
- Android 增加食品期限、物品位置/售后筛选、加载范围、预算跨月和周期事项状态；库存校正保留备注及原批次修订。
- 原生离线行程补齐跨夜住宿、范围外安排、到达时间与清单状态，并用无 Android 运行时依赖的渲染器验证。
- 共同能力发现补齐售后、预算、续费术语与中英文任务排序；MCP 参数错误返回可直接使用的合同查询提示。
- 完整隔离回归 389/389、离线 Agent 19/19、合同/边界/类型通过；Android 编译与单测验证见 [交付记录](native-agent-daily-2026-10-22.md)。本轮未部署或构建 APK。

## 2026-10-22：其他生活领域工作台

- 补充 10 个库存、家庭维护、周期支出、旅行和阅读项目的一手参考，见 [清单与取舍](../research/daily-workspaces-2026-10-22.md)；本轮未核实仓库创建 / 最近提交时间，不把检索日期称作发布时间。
- 食品与物品期限由共享核心按日历日和时区计算，Web 增加期限筛选、位置搜索和真实覆盖提示。
- Web 新增预算与周期事项入口，保留支出原额、未知金额、原定 / 调整日期与关联记录；资料支持连续分页、失败重试和响应竞态处理。
- 离线行程单补齐范围外安排、结束时间、跨夜住宿和清单状态。
- 合同 / 边界 / 类型 / 包测试通过，完整隔离回归 387/387、桌面与 390px 浏览器、Web 构建、Android 编译通过。见 [交付证据](daily-workspaces-2026-10-22.md)。未部署、打包 APK 或调用真实模型。

## 2026-10-22：Agent 精简入口与训练发现

- 调研 12 个新增相关项目，其中 9 个仓库创建于 2026 年；记录来源、维护时间、许可、适用点和后续优先级，见 [参考项目清单](../research/related-projects-2026-10-22.md)。
- 可选 compact MCP 使用发现、只读、写入和回执恢复四个入口，保留共同合同、Executor、固定 profile/scenario、图片和分页；默认 full 兼容已有客户端。
- 个人完整权限下初始目录从 113 个工具/195,494 字节降至 4 个/3,785 字节（98.06%）；不代表整个会话 token、延迟或真实模型成功率。
- 补齐个人 MCP 的训练进度能力与中文训练术语。`pnpm check`、隔离 PostgreSQL 回归 382/382、离线 Agent 检查 19/19 通过。
- [交付证据](agent-compact-2026-10-22.md)、[使用说明](../agents/integration.md)。未部署、刷新线上 Gateway、构建 APK 或调用真实模型。

## 2026-10-18：首页训练入口与训练流程

- Android 首页默认添加训练计划卡片，旧账号首页一次性迁移后允许移动和隐藏；首页、计划与健康入口均可进入训练。Web 首页卡片直达独立训练分区。
- 两端按今日训练、动作库、我的计划组织；支持跨部位搜索、组合排序、开始训练、逐组次数／重量、完成及撤销、组间休息和结束保存。
- 按账号恢复草稿，Android 使用加密存储和固定提交命令；只保存确认完成的组，主题编辑保留既有计划日期安排。
- [使用说明](../guides/workout-menu.md)、[验证与交付边界](training-experience-2026-10-18.md)。未部署、构建签名APK、改线上个人计划或创建提醒。

## 2026-10-16：居家训练自选菜单

- 新增 40 个徒手／哑铃动作及部位、难度筛选，默认示例为周一、二、四；Web 与 Android 支持按主题自选、保存菜单和填写实际组数。
- 复用既有计划、训练记录及账号同步队列；共享合同校验动作快照，计划保存不产生执行事实，普通旧版备注保持兼容。
- 力量训练不按时长自动加量。Android 内置文字动作库离线可用，教学参考仍需联网，逐动作离线示范素材未新增。
- [菜单与使用说明](../guides/workout-menu.md)、[验证及交付边界](workout-menu-2026-10-16.md)。未部署、构建 APK、修改线上个人计划或设置提醒。

## 2026-10-15：网页资料与助手恢复

- Web 接受 SingleFile / UTF-8 HTML，保留认证下载原件，以受限 Worker 提取纯文本并建立可更正修订、
  来源片段与检索；用户更正优先，同网址另存保留为独立副本。任务继续复用 Executor、唯一键、租约和 attempt。
- 助手按连续事件序号去重和分页补读，支持刷新发现原 Run、断网恢复及可信活动卡片；停止先显示请求状态，
  终态排空事件后确认，已提交回执保留。恢复只观察原运行，不重发消息或重放业务写入。
- 完整隔离回归 351/351、离线 Agent 19/19、底座 11/11、合同/边界/类型和 Web 构建通过。
  真实浏览器桌面与 390px 窄屏流程通过，Android 编译及单测任务通过并复用缓存。
- [交付与验收边界](web-snapshots-and-run-recovery-2026-10-15.md)、[架构](../architecture/web-snapshots-and-run-recovery.md)、
  [使用说明](../guides/web-snapshots-and-assistant-recovery.md)。未部署、调用付费模型、改生产数据、升级 Gateway 或构建 APK。

## 2026-10-14：复查修复、服务发布与真实 Agent 恢复

- 补齐餐次/购买原件关系、任务租约读取和锁等待到期恢复；可信代理按服务端配置区分运行时，网页来源标头在反向代理处清除。
- 完整隔离回归 334/334、底座验收 11/11、Web 构建和浏览器交互、Android 编译及 50 个单元测试通过。
- 已推送并部署 `eb2fdb8`，API/Worker 健康；Hermes/OpenClaw 工具目录已刷新。两个独立 Hermes 真模型会话和一个 OpenClaw 常驻 Gateway 新会话完成共同读取及任务接手；修订历史和真实回执最终核对通过，验收记录已完成/归档。
- 发布路径、真实模型口径与边界见 [复查和发布记录](personal-agent-foundation-review-2026-10-14.md)。未构建 APK、运行真实定时任务或发送外部消息。

## 2026-10-14：个人 Agent 数据底座与配套应用

- 完成有类型和有效期的个人意图、一致快照规划材料、统一对象与既有关系展开。
- 完成跨客户端检查点、短期租约、可信写入来源、独立消费者变化游标，以及有依据观察和工作流经验。
- Web 与 Android 计划新增目标与助手入口；Web 支持类别导出和恢复新副本。原件与既有采集流程继续复用。
- 完整隔离 PostgreSQL 回归 331/331，通过合同、边界、类型、Web 构建及 Android 编译和单元测试。
  18 类离线 Agent 场景通过；没有上线、APK、付费模型或实际 Gateway 验收。
- 具体语义、分页和迁移边界见 [架构](../architecture/personal-agent-foundation.md) 与 [交付证据](personal-agent-foundation-2026-10-14.md)。

## 2026-10-13：任务上下文、Web 来源与离线 Agent 评测

- P1 新增共同只读 `agent.context`，按明确场景、字面查询、日期、稳定来源与记忆键检索；
  权限在排序限量前过滤，来源修订、摘要、记忆、覆盖数量和数据库时点处于同一 SQL 快照。
  HTTP、CLI、MCP 与内置 Agent 共用合同，结果按实际 UTF-8 JSON 字节有界。
- P2 Web 用 Host 查询事件生成“本次查询的来源”，可打开原有领域详情和 Library 指定历史修订；
  点击和断线恢复重新校验来源，模型文字不产生可信来源或保存回执。
- P3 自动销毁的本机 PostgreSQL 与合成数据覆盖 18 类检索/恢复场景，独立报告检索和来源指标。
  真实模型观察另设 opt-in 命令，本批未执行；生产发布、Gateway 刷新和 Android 仍为后续范围。
- 验证结果与口径见 [交付证据](agent-task-context-2026-10-13.md)。

## 2026-10-12: semantic discovery, scenarios and debugging

- Life owns an authorized business glossary, task-ranked capability discovery, six scenario bundles and
  generated catalog snapshots. HTTP, CLI, MCP and the built-in assistant share the same contracts and QueryService.
- Web adds a lazy-loaded tool catalog/debugger and explicit purchase ratings, repeat intentions and experience
  notes. Ordinary writes keep the existing Executor, command recovery and revision checks. Catalog comparison
  is read-only and follows the existing whole-release lifecycle.
- All 313 tests pass with a disposable UTF-8 PostgreSQL cluster; contracts, boundaries, TypeScript, package tests
  and Web build pass. Desktop and narrow-screen preview is checked. See [delivery evidence](agent-semantic-catalog-2026-10-12.md).
  No deployment, APK, production data or paid model call is included.

## 2026-09-24: Google travel maps for international trips

- Web and Android Travel maps now scope markers to the selected trip, offer day/all views, show numbered planned stops and illustrative straight segments, and keep optional or unlocated stops out of connectors. Each connected leg can open Google Maps road directions. Browser and native Google keys use separate restricted configuration paths; missing keys show a coordinate preview. See [Google travel map delivery](google-travel-map-2026-09-24.md). Production deployment, Android APK and live Google map acceptance are separate release steps.

## 2026-09-24: integrated day view and same-day memories

- The daily domains and Money/Travel/Library workspaces are merged. A bounded `life.day` read now counts and pages visible facts across domains by a selected local date; `life.memories` reads actual records from the same date in the preceding five years. Existing explicit cross-domain links open their sources in Web and Android.
- Library vision output now becomes a normal revisable source-linked revision when the initial record has not been edited. It does not create Money or Health facts. See [integration delivery](life-integrated-experience-2026-09-24.md) for semantics, references, validation and limits.

## 2026-09-24: daily domains strengthening

- Health progression uses only comparable executed sessions; missing evidence produces no next target. Recipe source import has local preview and explicit save, while food stock is manually versioned with expiry and conservative shopping gaps. Owned items gain structured locations and authenticated QR links. Project actions gain optional local-day times and browser draft recovery. Web and Android have usable entries.
- See [daily domains delivery](daily-domains-2026-09-24.md) for semantics, validation, reference projects and device/external limits. No deployment or signed APK is part of this batch.

## 2026-09-24: Money / Travel / Library record workspaces

Monthly Money import reconciliation, versioned Travel checklists with downloadable offline itineraries, and Library vision processing are implemented for Web and Android. The Library processor is verified with a local stub; no real visual model endpoint or production content was used. See [delivery details](money-travel-library-records-2026-09-24.md).

## 2026-09-24: Travel planning assist

- Web Travel can add saved places to a selected day, suggest a geometric order within unconstrained draft blocks,
  save an empty day, and show numbered stops with broken-at-unknown straight connectors on the day map.
  Fixed-time, anchor, completed and unlocated stops retain their positions. Existing
  Executor, permissions, idempotency and day-plan revision checks remain the write path.
- See [the legacy comparison](travel-feature-recheck-2026-09-24.md) for verification and remaining real-data,
  external-service, device and product-code work.

## 2026-09-24: native planning and service-card actions

- Android Meals now edits and copies meal plans, builds shopping lists and updates item states. Money adds editable
  budgets, recurring plans and occurrences, spending intents tied to recorded purchases, consumable use cycles and
  actual use entries, plus prepaid service-card creation, use history and corrections. Health body trends keep
  per-account display preferences.
- Writes reuse the existing offline command queue and refresh after commit. See [native planning follow-up](native-planning-follow-up-2026-09-24.md)
  for the old-project comparison, scope and remaining increments.

## 2026-09-24: legacy sleep insight recheck

- Compared the old Health sleep quality statistics with the current Life daily projection and native screen. Added a bounded, owner-scoped `health.sleep_insights` read capability and a 30-day native summary. Bedtime regularity requires at least three nights with start times; missing stage and interval evidence stays unknown. See [the comparison](legacy-feature-recheck-2026-09-24.md).

Design baseline: `shadow-life-migration-gap-design-2026-09-08.md` SLG-1. The table separates source modeling, usable operations, migrated production data, and actual cutover. A schema or command alone is never counted as a completed migration.

## 2026-09-22: service cards and actual redemptions

- Added separate prepaid service cards linked to existing purchase/payment records, with explicit use history,
  integer balances, expiry, versioned corrections and reversible mistaken deductions. Uses never create money entries.
- API, CLI, built-in Agent and personal MCP share the same contracts and Executor. Web Plans → 次卡 and Android
  Money → 次卡 expose card editing and use history. Hermes workflow examples distinguish purchase, actual redemption and extra payment.
- See [service card semantics](../architecture/service-cards.md). Source verification and operational rollout are
  recorded separately; no Android APK is included in this delivery.

## 2026-09-22: Health display semantics and release history

- Android Health/Meals now use labeled semantic colors, explicit reference ranges and activity goal semantics.
- Samsung vital extrema and skin temperature retain their context; sleep sessions, workout pace/speed and
  activity energy provenance are exposed from existing synchronized facts.
- Health → 起飞 adds monthly calendar, scoped counts, date intervals and detail navigation through an
  owner-scoped, bounded read capability. See [display semantics](../architecture/health-display-semantics.md).
- Validation: all 258 tests pass with disposable local PostgreSQL; contract generation, dependency checks,
  TypeScript and Android compilation plus all 45 unit tests pass. No deployment, APK or device acceptance is included.

## 2026-09-22: Agent usability and one maintained MCP entry

- Repository MCP and operational runtime templates now share one implementation, with personal planning
  capabilities, exact schemas, single-request discovery, bounded legacy discovery, structured errors,
  validated local-image receipts and by-command recovery. Built-in Agent receipt queries remain reads.
- Historical date-window search and meal cursor transport now support complete bounded record checks.
  A reusable skill includes contract-tested examples and precise multi-domain image verification.
- All 256 tests pass on disposable local PostgreSQL; source checks and runtime-shim validation pass.
  Live Gateway refresh/deployment is not included. See [Agent usability delivery](agent-usability-2026-09-22.md).

## 2026-09-22: Life home and presentation hierarchy

- Android now names the home destination Life (生活); Web mirrors the name. Home cards retain saved customization
  and distinguish their reporting periods. Domain cards and details use consistent summaries, content, and actions.
- Presentation corrections cover currency-isolated decimal summaries, unknown nutrition, local-date timeline
  grouping, bounded upcoming agendas, and expandable record evidence. See
  [Life home presentation](life-home-presentation-2026-09-22.md) for scope and verification limits.

## 2026-09-22: daily travel interaction and linked record details

- Android and Web expose one selected travel day at a time, including empty dates. Native day editing uses
  stable stops, trip-local times and the existing versioned command queue; Web keeps maps scoped to the day.
- Explicit meal/payment/purchase, refund/original and travel-fare relationships are navigable and permission
  projected. Detail pages separate business objects and fold long lists and technical history.
- Scope, reference products, browser verification and remaining device acceptance are recorded in
  [Travel and domain interaction delivery](travel-domain-interactions-2026-09-22.md).

## 2026-09-21: authoritative daily record completeness check

- Added the read-only `life.daily_record_check` capability and HTTP/Agent transport. One database read returns
  local-date meal counts by period/type, confirmed purchases and money entries, effective Health fact/step counts,
  source status, and the previous wake date's sleep status.
- Omissions are emitted only from explicit configurable expectations. The default checks a three-record meal
  minimum without guessing which named meal is missing; purchase and money minimums are disabled. Nutrition,
  step, exercise, habit, and sleep goals are never invented, and an absent previous-night sleep fact remains
  pending unless a source explicitly reports a permission or cursor issue.
- Regression fixtures cover 2026-09-18 (four meals, 27 Health facts, 14,444 steps), 2026-09-19 (one meal,
  31 facts, 1,911 steps), and 2026-09-20 (same-night sleep and absent habits are not omissions). Contract,
  boundary, TypeScript, API, kernel, and isolated PostgreSQL checks pass; Android is unchanged and no APK is
  required for this server/runtime capability.

## 2026-09-15: consumable balances and folded purchase detail

- Use cycles now retain optional comparable package quantity, explicit intake matching, daily-use estimate,
  replenishment threshold/lead time, time zone, reminder mode and a concrete purchase-item link. Remaining
  quantity is rebuilt from current effective intake facts; incompatible dimensions are reported, never summed.
- Unknown package size is an explicit `needs_specification` state with no fabricated depletion date or reminder.
  Threshold notifications reuse the notification inbox and have a stable idempotency key.
- `life.update_purchase_items` repairs an existing folded purchase under an expected aggregate revision, retains
  the original summary and full prior snapshot, and never creates another order or amount. Consumption statistics
  report folded/supplemented coverage and exclude folded summaries from product rankings.
- Web and Android expose the resulting balances; Web also supplies minimal versioned repair, specification and
  replenishment-completion entry points. No production data, deployment or APK is changed by this source batch.

## 2026-09-14: consumption and item statistics

- Added the shared `life.consumption_stats` contract, HTTP/Agent query, PostgreSQL fact reader, and
  versioned `consumption-stats-v1` classification in the kernel.
- Web and Android now expose 1/3/6/12-month filters, scope/category filters, monthly trends, merchant
  and item rankings, time distribution, coverage, and minimal unknown lists.
- This is a query-time derivation: no production data, materialized summary, migration, or destructive
  historical backfill was introduced. See `docs/architecture/consumption-statistics.md` for semantics,
  audit, and rollback constraints.

| Source and reviewed SHA | Life fact model                                                                                                                                                         | Usable operation and verification                                                                                                                                                                                                                                                                                                                      | Production migration                                                                 | Formal takeover and retirement condition                                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Health `800af69`        | Meals, nutrition snapshots, raw revisions, body/sleep/activity/workout/habit projections, habits/goals/workout plans                                                    | Meal aggregate, correction, templates, batch cursor, queued normalizer, daily rebuild and versioned Health plans have contract and journey coverage                                                                                                                                                                                                    | Synthetic importer only; real owner map, snapshots, photos and device backlog absent | Not taken over; real Health Connect/Samsung/scale runs, full history reconciliation and old writers stopped                          |
| Ledger `2465b89`        | ConsumptionRecord, MoneyEntry, refunds, purchase lines, budgets, recurring plans/occurrences, spending intents and use cycles                                           | Exact money, payment method, independent payment date, correction/void, concurrent refund rules, due materialization and planning detail have contract and journey coverage                                                                                                                                                                            | Synthetic exact-scale USD sample reconciles; no real ledger snapshot imported        | Not taken over; real balances/relationships reconcile to zero and old API/jobs/queues are frozen                                     |
| Travel `56fb024`        | Trip, reservation, segment, visit, linked fare, Place, personal theme map, imported track, day plan, immutable plan version, member run and per-stop outcome            | Map-first workspace, candidate/anchor collections, create/correct/full detail, stable stop identity, version-pinned in-transit mode and deterministic Bundle/GPX/ICS export are covered; portable Bundles have read-only preview and copy restoration; content visibility is applied consistently across detail, search, timeline, overview and export | No production Travel bundle mapped                                                   | Not taken over; reviewed real-data recovery and current trip migration remain release work                                           |
| Archive `a6f294f`       | Library item/revision, annotation, immutable original, processing job, derivation, indexed snippet, reading state, proof, legacy URI, asset/version/blob and read grant | Capture/revise/read, protected originals, text extraction, external processor claim/failure/completion, full-text snippet lookup, reading resume and explicit legacy proof states are implemented                                                                                                                                                      | No production archive bytes or old proof chain imported                              | Not taken over; reviewed real URI mapping, old-key verification corpus and production export/restore remain release work             |
| Platform `57424fc`      | Principal, effects, write epochs and resource grants                                                                                                                    | JWT verification plus server-side Web OIDC PKCE session; transaction write fence shared by HTTP/CLI/MCP/Agent. The old central Access/Session design remains an unimplemented Platform project, not a Life-local service                                                                                                                               | Identity data is intentionally not copied                                            | Not taken over; production issuer/client configuration and account session run are release gates                                     |
| Nexus `2df5787`         | Thread, Message, Run, event log, short-lived object Context Pack and bounded durable memory                                                                             | Conversation recovery, capability-filtered MCP discovery, Host-only operation receipts, typed run states, stop/sequence recovery, permission-rechecked object context and explicit/aggregate memory filtering pass automated tests; Web and Android can now select prior threads or start a new one, with older-message pagination                     | Historical Nexus conversations not imported                                          | Not taken over; configured real Runtime evaluation and attachment-to-assistant flow remain release work                              |
| App `6bd237b`           | Account-isolated pending commands, attachments and encrypted receipts                                                                                                   | Share text/image, OIDC Authorization Code + PKCE and WorkManager refresh exist; Room 6 preserves the Room 5 accountless-row quarantine, adds receipt-driven Health Connect round progress, encrypts known-account command/attachment payloads with per-account Keystore keys and exposes bounded queue recovery without changing command IDs           | No installed-device queue migrated                                                   | Not taken over; configured issuer, Keystore/process-death matrix, Health Connect Changes and device compatibility remain SL-03/SL-05 |

## Current implementation packages

| Package                                           | State                                                                                    | Evidence required to close it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SL-00 completion ledger                           | Implemented in this document and `health-ledger-inventory.md`                            | Keep source SHAs and four dimensions current on every migration change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| SL-01 core correctness                            | Implemented and PostgreSQL-verified                                                      | Fixed-SHA migration `0001` remains immutable and upgrades through additive migrations, including an exact-checksum bridge for the known intermediate schema; old receipts/events are normalized while compatible fingerprints still replay; exact decimals survive JSON reads and cursor timestamps preserve PostgreSQL microseconds; regression also covers replay during freeze, date-only payment, active-refund accounting, cross-subject asset denial/read grant and database-owned snapshot pagination                                                                                                                                                                                                                                                                                          |
| SL-02 device to projection                        | Implemented for server ingestion                                                         | Raw batches and manual measurements create durable invalidations; Worker/recovery rebuilds facts, activity, sleep, wellbeing, workouts and habits transactionally; daily activity chooses the greater of device summary and independent workout total and rebuilds after deletion; isolated PostgreSQL journey verifies first build and refresh                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| SL-03 login and assistant first path              | Partly implemented                                                                       | Web and Android OIDC PKCE/session refresh, conversation recovery and structured missing-fact continuation exist; Runtime events are revalidated at the Host and only Executor results create bound receipts. A Web detail can attach a 15-minute object/version reference pack; creation and every run recheck current effects, ownership, expiry and optional thread binding, while the Runtime still queries facts on demand. Durable memory accepts only explicit preferences or algorithm-versioned aggregates with authorized evidence; model inference has no persistence contract. Android version code 16 and Room 5 add encrypted queue recovery and verified receipt display. A configured issuer/device run, real Runtime evaluation and attachment-to-assistant binary flow remain        |
| SL-04 original assets and importer                | Partly implemented                                                                       | Exports now have deterministic JSON, exact schema metadata, per-table/catalog/snapshot hashes and a snapshot-bound field disposition audit; manifests are verified from actual bytes, apply/replay is idempotent, reconciliation reads targets in both directions, and final delta preserves revisions/tombstones while detecting target mutation. The guarded empty-database restore drill verifies exact target schema, first apply, replay and fresh readback; full reviewed production mappers, real asset/old URI relationships and a production-data recovery drill remain                                                                                                                                                                                                                      |
| SL-05 Health/Ledger daily replacement             | Implemented at server capability level; typed Web entry and review workspaces are usable | Detail queries, habits/goals/workout plans and actual workout execution, recurring occurrences, intent/use-cycle, food/recipe catalogs, immutable recipe meal snapshots, bill review and Worker materialization are wired through HTTP/MCP/Agent; Web preserves actual date, independent payment date, time zone, correction reasons, known/unknown nutrition and explicit recipe consumption fraction; installed Android device validation remains release work                                                                                                                                                                                                                                                                                                                                      |
| SL-06 complete travel                             | Implemented at portable server/Web capability level and PostgreSQL-verified              | Personal theme maps keep candidates, anchors and collection-only “visited” state separate from Visit facts; the map-first Web workspace shows coordinate-relative places without an external provider, immutable-plan in-transit progress, GPX import and Bundle/GPX/ICS downloads. Reservations/segments/visits carry explicit content visibility, with actual visits private by default and sensitive reservation fields still author-only. Bundle recovery requires read-only structural/semantic preview, restores a new owned copy with remapped places/maps and stable stops, and deliberately does not invent members, runs, sources or fare links. Invitations, route-provider geometry, memories and production restoration remain product/release extensions rather than this portable core |
| SL-07 archive takeover                            | Implemented and PostgreSQL-verified at portable server/Web capability level              | Revision, annotation, immutable originals, queued/versioned processing, indexed citable snippets, reading resume, SHA-256 asset proofs, explicit old URI status and Ed25519 compatibility verification pass the isolated journey. The Worker only performs bounded UTF-8 text extraction; OCR/transcript require a real processor to list, claim and return a derived asset or failure. Protected originals remain attachment-only and legacy keys/signatures are omitted from normal detail reads. Reviewed real URI mapping, old-key verification corpus and production export/restore remain release work                                                                                                                                                                                          |
| D1 owned items and cross-domain review            | Implemented and PostgreSQL-verified                                                      | Only an explicit user action creates an OwnedItem from a purchase line or manual entry. Item revisions, exact Library document versions, maintenance/after-sales events, optional cost links and state transitions are subject-scoped. Reviews use fixed program logic, preserve original-currency totals, coverage, bounded evidence and algorithm version, can be recomputed after corrections, and make no health-causality or opaque-score claim                                                                                                                                                                                                                                                                                                                                                  |
| D2 life projects, meal planning and foreign money | Implemented and PostgreSQL-verified                                                      | LifeProject owns only goals, milestones, actions and permission-rechecked stable references. Meal plans freeze exact recipe revisions, scale and aggregate ingredients into version-bound shopping lists, and never turn a planned or bought item into intake. Foreign entries preserve original amount/source scale and store conversion provenance, trip links and shared allocations separately; travel links are hidden when current travel read authority is absent                                                                                                                                                                                                                                                                                                                              |
| SL-08 release cutover                             | Not executed                                                                             | Production snapshot, restore drill, real client/device/runtime runs, final reconciliation, writer freeze and explicit release operation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## Verification on 2026-09-09

- Contract generation, dependency boundaries, all TypeScript checks and non-PostgreSQL tests pass for the current source changes. Web production build is rerun before commit.
- A fresh disposable PostgreSQL run applied all fourteen migrations and passed the expanded journey. It recreated the fixed `c418d9f` `0001` checksum, bridged only the known `bd38674` intermediate schema, preserved six-decimal large money values and microsecond cursor ordering, materialized a January month-end plan through March without drift, rebuilt activity energy after a workout deletion, and kept an active Travel run pinned while a newer plan version was published.
- A synthetic apply plus final-delta reconciled with no differences. With both write epochs frozen and queues drained, `cutover-check` returned ready; after adding an unexpected intake child, a direct second reconciliation reported the exact child-array difference, returned `complete: false`, and exited 2. Manifest verification tests cover correct bytes, missing files and path traversal.
- A second isolated delta journey changed a migrated money fact, tombstoned a removed meal, retained the prior meal snapshot, reconciled cleanly and replayed twice without another write. Mutating the target before a later replay changed that batch to `conflict` instead of accepting stale evidence.
- Contract generation, dependency boundaries, all TypeScript checks, 37 non-PostgreSQL tests, the PostgreSQL journey and Web production build pass on the current local source. The prior Android `compileDebugKotlin` remains valid because this batch does not change Android source or schema; no APK was packaged.
- Production data, services, DNS, real Runtime, APK and physical health devices were not touched. A configured issuer and installed-device run remain release work.

## Verification on 2026-09-10

- Runtime-forged start/commit events fail Host validation without entering the Executor. Query results cannot
  create a saved badge; only an Executor-owned `operation.committed` event can do so.
- Empty streams, invalid events, explicit input requests, user stop, partial text, write-then-EOF and SSE
  sequence parsing have focused API/adapter/Web regression coverage. A committed operation remains visible and
  queryable when the enclosing run later becomes interrupted.
- Contract generation, dependency boundaries, all TypeScript checks, 46 non-PostgreSQL tests, the full
  fourteen-migration PostgreSQL journey and the Web production build pass. Android was unchanged and no APK
  was packaged.
- Permission-aware dashboard loading keeps successful domains visible when a sibling read fails, and omits
  domains not exposed by capability discovery. Agent context tests prove that an agent-only or money-only
  client cannot retrieve meal templates or food aliases.
- Typed Web command builders and PostgreSQL readback cover money counterparty/category/payment method/note,
  meal type/note with a payment on a different date, and weight as a real health metric with label/unit/note.
  Contract generation, boundaries, all TypeScript checks, 54 non-PostgreSQL tests, the PostgreSQL journey and
  Web production build pass; Android was unchanged and no APK was packaged.
- Asset boundary regressions prove that an SVG/HTML original is attachment-only, active media receives no
  inline preview, and allowlisted raster preview keeps exact bytes under no-store/nosniff/same-origin policy.
  The non-PostgreSQL suite now contains 57 tests.
- Android Room 5 versions command, receipt and attachment envelopes, uses per-account Keystore AES-GCM with
  account/subject/type/ID authenticated data, and excludes device-bound ciphertext from backup and transfer.
  The worker recovers unknown command results before replay, validates the complete execution binding, keeps
  stable IDs, isolates item failures, caps automatic retries at eight and leaves explicit retry/confirmed
  cleanup in the queue UI. A SQLite version-4 fixture preserved known/accountless command and attachment rows
  while moving them to `needs_encryption`/`needs_account`; the generated Room 5 schema and final Android source
  pass `compileDebugKotlin`. No APK was built.
- Meal timeline reads now use one bounded parent query plus batched item/source/payment reads, keep a stable
  date/creation/ID order, omit the payment query without money permission, and remain at three or four SQL
  statements regardless of page size. Money planning validates real calendar months and uses half-open date
  bounds instead of formatting every expense date; migration 0015 adds matching meal and budget indexes, and
  the isolated PostgreSQL journey asserts both fixed query counts and usable index plans. Contract generation,
  dependency boundaries, all TypeScript checks and 58 non-PostgreSQL tests pass for this batch.
- Monthly planning now returns only plans and occurrences attributable to the requested month, intents whose
  intended date is in that month, and use cycles overlapping it. Every collection has a stable order, hard
  limit and explicit truncation flag; the response states its half-open date window and limits. Migration 0016
  adds the corresponding planning indexes. Contract and PostgreSQL regressions cover invalid/maximum years,
  cross-month exclusion, a 101-row truncation boundary and index usability. All TypeScript checks and 59
  non-PostgreSQL tests pass.
- Health source reads now fetch all authorized source instances and their cursors in two stable, batched
  statements instead of one cursor query per source. Migration 0017 adds the subject/source cursor index; the
  PostgreSQL journey asserts both the fixed statement count across multiple sources and the usable index plan.
- The Today page now consumes server-side per-date metrics instead of treating fetched page lengths as totals.
  A typed, permission-trimmed overview counts meals, confirmed money facts by currency, effective Health facts,
  visible visits and locally dated Library captures with freshness timestamps. The unified timeline uses actual
  occurrence instants, an authorization-bound snapshot cursor and explicit DTOs rather than merging arbitrary
  per-domain JSON in the browser. Migration 0018 adds the first overview paths; contracts, permission tests,
  API route parsing, Web loading tests and the PostgreSQL journey cover partial access, local dates, ordering and
  late-write exclusion. All TypeScript checks, the complete non-PostgreSQL suite and the Web production build pass.
- Android now has an explicit Health Connect permission and sync path for weight, steps, sleep and exercise.
  Each type resumes from the server-committed opaque Changes token, serializes one encrypted idempotent batch at
  a time, preserves provider IDs across upserts/deletes, and records permission revocation or token expiry before
  a bounded rescan. Initial capture refuses silent truncation beyond the documented 30-day/1000-record window.
  Source/queue/rescan failures are visible in the Android UI. Migration 0019 and the worker align provider
  millisecond versions with PostgreSQL bigint semantics. Kotlin compilation and the isolated PostgreSQL journey
  pass; signed-device, Samsung-provider and physical permission/process-death evidence remain release acceptance
  and are not claimed by this source-level implementation.
- The Web Health workspace now loads daily projection status, selectable 90-point metric trends and every
  authorized source independently, keeps a missing daily projection as an honest empty state, and reports
  section-local failures without hiding sibling data. Source cards expose permission, generation and cursor
  freshness but never render opaque cursor contents. The unified Plan tab creates typed Health goals, habits and
  workout plans alongside budgets, normalizes weekly schedules, preserves workout notes and hides plan kinds the
  current capability set cannot write. Focused Web tests, all TypeScript checks and the production Web build pass.
- Today now includes bounded, permission-trimmed action context instead of metrics alone: open recurring
  occurrences due by the selected date, unhealthy Health source/cursor states, and trips active on that date.
  The Web presents these as a compact attention section and keeps a truthful all-clear state. Migration 0020
  adds the open-due, source-state and trip-window read paths; a fresh isolated PostgreSQL journey applies all
  twenty migrations and verifies the three result families, authorization trimming and usable query plans.
- Ledger imports now deterministically parse bounded CSV, JSON and Markdown statements into review candidates
  without writing accounting facts. Raw rows, parse issues, source hashes, external IDs and duplicate links are
  retained; confirmation reuses the normal entry/refund constraints, and refunds still require an explicit
  original expense. Exact counterparty rules are visible, versioned and reversible: a reviewed non-refund may
  remember its type/category/payment method, later candidates explain the rule IDs applied, and disabled rules
  stop affecting new batches without rewriting history. The Web supports stage, per-row repair/confirm/ignore,
  rule creation and rule disablement. Migration 0021 and a fresh PostgreSQL journey verify duplicate-file replay,
  duplicate transactions, invalid repair, linked refunds, rule hit/confirmation/disable and subject isolation.
- Unified records now expose a stable, bounded timeline with domain filters, keyset pagination and shareable
  object URLs. Meal and money links open the permission-trimmed aggregate with relationships and evidence;
  Travel children point back to their authorized trip context; Library opens its revision/proof context; and
  every effective Health fact has a provenance detail that identifies its manual source or raw source identity
  without exposing device cursors. Meal, money and manual Health details can be corrected with an expected
  revision and reason. Device-derived Health facts remain read-only and must change through source versions.
  Migration 0022 preserves manual Health snapshots, invalidates both affected daily projections on date moves,
  and the fresh PostgreSQL journey covers stale revisions, subject isolation and timeline parent references.
- Training plans and actual execution are now distinct facts. A manual workout may reference an active owned
  plan, records only metrics the user supplied, never pretends to be a device raw row, and invalidates the
  affected daily projection. The Web shows active plans and recent actual sessions. Migration 0023 and the
  isolated journey cover linked execution, an unlinked session and rejection of an unavailable plan.
- Personal foods now extend the existing `food_references` identity instead of creating a competing catalog.
  Serving facts, optional nutrition, provenance, archive state and reasoned revisions remain subject-scoped.
  Recipes snapshot validated owned food references plus free ingredients; recording a meal requires the exact
  recipe revision and an explicit consumed fraction, and later recipe edits cannot rewrite the saved meal.
  Search is bounded and permission-checked across HTTP, MCP and Agent dispatch. The Web keeps unknown nutrition
  visibly unknown and supports create/edit/archive plus recipe-to-meal capture. Migration 0024 and a fresh
  PostgreSQL journey verify all 24 migrations, version history, stale revision rejection, subject isolation and
  historical snapshot stability. Contract generation, dependency boundaries, every TypeScript project, 91
  non-PostgreSQL tests (90 pass and the database-only journey is skipped), the explicit PostgreSQL journey and
  the Web production build pass. Android was unchanged; no APK was packaged and nothing was deployed.
- The legacy PostgreSQL exporter now records type/nullability/primary-key metadata, recursively preserves
  instants, bigint values and bytes, canonically orders rows, and binds table, catalog and snapshot hashes. A
  snapshot-bound mapping review must explicitly dispose every discovered table and column; generated skeletons
  are complete but blocked until reviewed. The guarded `restore-drill` also requires an empty target at the
  bundle's exact schema, then proves one initial apply, an all-replay second pass and fresh reconciliation. The
  synthetic fixture completed 2/2 apply, 2/2 replay and zero-difference readback on a fresh 24-migration database;
  its second invocation was rejected because the target was no longer empty. No real source or production target
  was accessed, so production mapping and recovery acceptance remain open.
- Travel now has personal theme maps with reasoned revisions, candidate/anchor/planned collection states, bounded
  GPX tracks and a map-first Web workspace with immutable-plan in-transit controls. Saving a map or importing a
  track cannot create a Visit. Bundle/GPX/ICS exports are deterministic and content-addressed; all-day ICS uses an
  exclusive end date. Explicit shared/private visibility is enforced consistently for reservation, segment and
  visit detail, search, timeline, overview and export, while confirmation codes, seats, fares, sources and private
  notes stay out of other members' payloads. A fresh isolated PostgreSQL journey applied all 25 migrations and
  passed map revision, cross-subject rejection, malicious GPX, Visit separation, member privacy and export-hash
  checks. Portable Bundle recovery now adds a read-only preview with content hash and bounded counts, rejects
  malformed or duplicate identities before any write, then restores a new owned copy without overwriting the
  source trip. Places and theme-map references receive new IDs, published plan snapshots retain stable stop IDs,
  and restored tracks receive hashes from newly serialized bytes; members, run progress, sources and fare links
  are explicitly omitted rather than guessed. Idempotent command replay returns the same restored Trip. All
  TypeScript projects, focused Web/API/Kernel tests and the Web production build pass. Real Travel data recovery
  remains open and is not claimed.
- Library now preserves a fixed source asset version through a durable processing state machine. The built-in
  Worker accepts only bounded UTF-8 plain text, Markdown and JSON, writes a separate derived text asset, indexes
  source-located snippets and leaves the original bytes unchanged. External OCR/transcript integrations have a
  permission-checked bounded queue plus explicit claim, failure, retry and completion commands; completion must
  bind a processor version and owned derived asset. Search includes derived snippets, and the Web can upload an
  original, inspect jobs, retry failure, resume an exact item revision and register an old URI without claiming
  proof validity. The compatibility verifier marks Ed25519 signatures valid only when the signature over the
  canonical ASCII SHA-256 digest matches the fixed original; uncheckable links remain `unverified`, and detail
  responses do not expose stored keys or signatures. Migration 0026 and a fresh PostgreSQL journey cover all 26
  migrations, immutable bytes, built-in and external processing, failure/retry, derived search, reading state,
  verified/unverified legacy links and cross-subject denial. All TypeScript projects, 115 non-PostgreSQL tests
  (114 pass and the database-only journey is skipped), the PostgreSQL journey and Web production build pass. No
  real archive data or issuer was accessed, no APK was packaged, and nothing was deployed.
- Assistant context is now an expiring reference envelope rather than a copied fact payload. Context Packs bind
  exact object revisions, optional thread and validity windows for at most one hour; creation and every read/run
  recheck ownership, current effects, expiry and thread binding before the Runtime can use the references. Durable
  memory accepts only an explicit preference or an algorithm-versioned deterministic aggregate and rechecks every
  evidence reference before returning it; there is deliberately no model-inference persistence category. Generic
  notifications contain no source content or amounts, respect enablement and local quiet hours, and support explicit
  snooze, dismiss and delivery transitions. The Web can attach the currently opened record for 15 minutes and manage
  notification preferences without embedding the record body in the conversation. Migration 0027 and a fresh
  PostgreSQL journey cover all 27 migrations, revision/subject/effect/thread/expiry denial, memory filtering,
  recurring and processing-failure notification materialization, redacted copy and delivery states. All TypeScript
  projects, 117 non-PostgreSQL tests (116 pass and the database-only journey is skipped), contract/boundary checks
  and the Web production build pass. The live Runtime evaluation harness now includes context-pack and notification
  redaction scenarios, but it was not run because no real issuer/Runtime endpoint was configured; no APK was
  packaged and nothing was deployed.
- Owned items now form an explicit purchase-line → item → versioned receipt/manual → maintenance/after-sales
  chain without treating every purchase as inventory. Updates and state-changing events preserve prior aggregate
  snapshots; foreign purchase lines, Library revisions and cost entries are rejected, while current read effects
  independently control purchase, document-title and cost visibility. Cross-domain reviews use `life-review-v1`
  to calculate period metrics by original currency, record coverage and at most 100 evidence references per
  domain, persist limitations against opaque scoring and health-causality claims, and create a new review revision
  when corrected source facts are recomputed. Migration 0028 and a fresh PostgreSQL journey cover all 28
  migrations, subject isolation, stale revisions, invalid maintenance after return, permission-trimmed reads and
  changed results after a money correction. All TypeScript projects, 119 non-PostgreSQL tests (118 pass and the
  database-only journey is skipped), contract/boundary checks and the Web production build pass. No APK was
  packaged and nothing was deployed.

## Verification on 2026-09-11

- Lightweight projects now organize milestones, action items and exact cross-domain references without copying
  source facts. Dynamic effects protect linked plans, recurring occurrences and habits; reads hide links whose
  domain is not currently authorized and recheck shared Trip visibility. Meal plans freeze exact Recipe revisions,
  scale decimal quantities in PostgreSQL and deterministically merge matching ingredients into a revision-bound
  shopping list. Marking an item bought may link an explicit purchase line, advances the real list revision and
  cannot create a Meal. Foreign-money writes preserve original currency and source precision, validate the
  conversion equation and allocation ceiling transactionally, and store FX provenance, optional Trip membership
  and shared allocation state in separate facts. Money-only reads omit Trip identities, while Trip-filtered reads
  require current travel authority. Migration 0029 and a fresh PostgreSQL journey cover all 29 migrations, stale
  references, subject/revision isolation, snapshot stability after Recipe edits, ingredient aggregation, purchase
  separation, invalid rates/allocations and cross-domain permission trimming. Contract generation, dependency
  boundaries, every TypeScript project, the complete non-PostgreSQL suite, the PostgreSQL journey and Web production
  build pass. No APK was packaged, no real issuer/device/runtime or production data was used, and nothing was deployed.

## Independent-review corrections on 2026-09-11

- F01–F03: Context Pack creation and reads now share a database visibility predicate. Mutable facts require
  their current effective revision; an active Library item may reference an independently addressable immutable
  Library revision. Bound packs require the matching thread even on direct HTTP reads (`thread_id`); omitted or
  wrong threads fail closed. `valid_from`/`valid_to` describe the selected fact window, while `expires_at` alone
  bounds access. Intake correction also advances the owning Meal revision. Aggregate memory is recomputed by the
  Host registry (`meal-count-v1` counts only the selected distinct, authorized Meal facts), rejects supplied values
  that disagree, and filters stale or unregistered historical aggregates on every read. Explicit preferences keep
  their ordinary direct write path. Creation and expiry use PostgreSQL `now()` with the existing one-hour constraint.
  Two new isolated PostgreSQL regressions pass, covering correction, void, cross-subject and shared-member denial,
  revoked effects, exact 5/15/60-minute TTL, delayed insertion, expiry, thread binding and command replay; 43 focused
  contract/kernel/API tests also pass. Real Runtime and device acceptance remain open.
- F04/F10: Generic monetary correction now rejects amount/currency changes while FX or allocation relationships
  exist, preserves note-only correction, and records source precision. A settled allocation blocks void until it
  is resolved; void waives unsettled allocations and subsequent allocation writes require a confirmed parent.
  Correction/void history includes exact FX and allocation snapshots. Current FX reads omit inconsistent legacy
  conversions. The migration CLI converts only exact money/intake decimal columns to strings before pg JSON
  decoding; source-scale integers and unrelated JSON numbers retain their types. Two isolated PostgreSQL tests
  pass, including real CLI apply/update/delete/replay and reconciliation with a value above JavaScript's safe
  integer range, all intake numeric fields, and trailing zeros. No historical migration checksum was changed.
- F05/F06: Shopping transitions lock the parent list before updating any child or calculating remaining items.
  A two-connection PostgreSQL barrier proves concurrent completion and reopening, unchanged children while blocked,
  stable replay, and revision conflict rejection. Asset storage preserves existing original IDs; MIME variants and
  derived representations receive deterministic logical identities independent of the byte digest. Plain text,
  Markdown and JSON all finish extraction without changing original bytes/hash/MIME, repeating the same derivation
  does not add assets, and cross-owner originals remain inaccessible. Both new database regressions, database TS,
  and the two text-worker unit tests pass.
- F07/F08: Health Connect steps now use `steps_interval` identities with exact start/end and provider origin.
  The fixed server policy sums a maximum non-overlapping interval set within one origin, then takes the greatest
  origin/device-total result. It intentionally does not sum competing providers. A whole cross-midnight interval
  belongs to its start date in the recorded time zone; no fractional per-minute distribution is fabricated.
  `steps_reconciliation` reports this conservative policy. Complete interval rescans retire covered old HC
  `daily_activity` encodings while preserving their original raw revisions and out-of-window history.
  Rescans carry a unique generation, explicit instant window and `complete:true`; Android reads every page into
  one bounded batch (maximum 1000), checks permissions again, then queues that batch atomically. Oversize, unread
  pages, permission changes and unknown record coverage cannot mark completion or delete absent records. Only
  fully contained missing facts are invalidated, with their IDs retained in `health_rescan_generations`; normalizer
  work is requeued without inventing provider versions. Expired/revoked cursors cannot become active through an
  ordinary upsert batch. Four fresh PostgreSQL regressions, 13 pure Kotlin policy assertions and Android
  `compileDebugKotlin` pass. The protocol follows the [Health Connect sync guidance](https://developer.android.com/health-and-fitness/health-connect/sync-data);
  real provider priorities, signed-device permission/process-death and Samsung acceptance remain open.
- F09: Runs have a persistent owner and 30-second lease renewed every five seconds. Reads/new runs/stop recover
  expired or pre-lease orphan runs as interrupted, while cross-instance stop persists a request for the live owner.
  User-message insertion and run admission are atomic. Executor commands validate and lock their run lease inside
  the business transaction; stop/recovery waits for admitted writes, and expired owners cannot start another write,
  append late events or insert a late assistant message. Committed operations bind run/tool IDs in the same
  transaction, allowing recovery to reconstruct a missing receipt event without replaying the business command.
  Two repository PostgreSQL tests and two real API/PostgreSQL tests pass, including local stub Runtime injection
  for stale contexts/forged aggregates. No external Runtime was invoked. Migration 0031 is additive.
- Final review validation: all 136 Node tests pass together with the isolated PostgreSQL cluster (zero failures
  or skips), including the 31-migration full journey. All TS projects, generated contracts, dependency boundaries,
  Web production build, Android Kotlin compilation and 13 pure Kotlin assertions pass. A real two-instance API
  heartbeat-stop test and a historical-snapshot-to-empty-database restore drill also pass. The final Health check
  verifies that an unchanged provider version reappearing after reconciliation returns its actual pending state
  without marking an incomplete cursor active. See [the F01–F10 delivery record](review-fixes-2026-09-11.md) for
  exact implementation SHAs, test paths, semantic choices and remaining device/production acceptance boundaries.

## Android independent re-verification follow-up (2026-09-11)

V01/V02 exposed gaps in the first Kotlin policy-only checks. The Worker now uses a directly tested production
JSON builder and a durable four-type round runner. Room 6 atomically stores each encrypted command with its
receipt continuation and advances only on a verified receipt; hasMore keeps the current type, a terminal page
rotates to the next type, and completed rounds do not self-start. 13 policy plus 117 production-path JVM
assertions, four actual emitted command contract checks, the Room 5→6 SQLite migration check and Android Kotlin
compilation pass. See [the scoped follow-up](android-health-reverification-fixes-2026-09-11.md). Real device,
provider and OS process-death validation remain release work.

## Library processing recovery optimization (2026-09-11)

After independent F01–F10 / V01–V02 re-verification, Library processing now uses a database-clock five-minute
lease and monotonic attempts. Expired work is discoverable and reclaimable; renew, completion and failure are
fenced after row-lock acquisition. Builtin text processing claims just before work and routes all job transitions
through the shared Executor, committing derivations/snippets/status together with receipts and Outbox events.
Migration 0032 preserves originals and terminal data. External processors must carry the returned attempt.
The complete serial PostgreSQL/Node suite passes 143/143, including seven new regressions; ten TS projects,
contracts, boundaries and Web build pass. One prior parallel run hit a temporary database teardown connection
race, retained as a test stability limitation. See the [research/design](../architecture/library-processing-recovery-2026-09-11.md)
and [delivery/validation record](library-processing-recovery-delivery-2026-09-11.md). No deployment or full historical migration is implied.

## Next-phase daily experience and UI optimization (2026-09-11)

- The Web shell now follows four stable daily destinations: Today, Records, Plans and Library. Assistant and
  quick-add are global overlays instead of peer destinations. Today prioritizes the next due item/current trip,
  bounded domain summaries, attention items and recent activity over technical collection counts. Desktop,
  390-pixel mobile, light/dark, focus and reduced-motion rules were reviewed against the local Life UI references.
- Every Web command now passes through one persisted controller. It stores the command before dispatch, coalesces
  an in-flight click, queries the authoritative operation before retrying an unknown outcome, and refuses to replace
  an unresolved intent. A refreshed page rechecks a cached receipt against the current server subject instead of
  trusting cross-session browser state; after a delivered success, an identical later click remains a new intent.
- A reusable searchable object picker exposes human titles, dates and exact revisions. Projects no longer require
  manual object IDs; owned-item receipts/manuals and foreign entries select real Library/Trip objects. Project
  rewriting is disabled when the caller cannot see every reference domain, avoiding a partial permission-trimmed
  snapshot deleting hidden links. Updating an action preserves its recurring-occurrence or Health-habit mirror.
- Projects now support edit, pause, resume, completion and reversible action completion. Meal planning supports a
  multi-entry draft, exact-revision edit/copy, optional shopping extras and reversible needed/bought/skipped states.
  Travel adds normal forms for trips, saved places, private actual visits and private reservations alongside the
  existing maps, immutable in-transit runs and portable import/export. Planned, purchased and actually occurred
  facts remain separate throughout these flows.
- Android version 1.0.1 uses the full responsive Web experience as its Life destination while retaining the native
  encrypted offline capture and Health Connect destination. The WebView permits only same-origin HTTPS in-app
  navigation, blocks file/content/mixed-content access and non-Web schemes, refuses authentication challenges from
  other hosts, and keeps NAS Basic Auth input out of source and APK configuration. Kotlin source compilation passes;
  no APK was packaged and no deployment, production data, Runtime or physical device was touched.

## Native production delivery follow-up (2026-09-13)

- The Android daily experience is now fully native rather than a Web destination. Today, Records, Plans, Library,
  domain workspaces, detail views, assistant, settings and recovery surfaces use typed Compose routes and generated
  API DTOs. The default dark design system was refined against the reviewed local Life references.
- The production API now accepts the dedicated public Android OIDC client through Authorization Code + PKCE. It
  verifies RFC 9068 access tokens, issuer, audience, signature and client allowlist, then applies an explicit
  server-owned single-user subject binding and effect ceiling. Browser Basic/proxy access and native Bearer access
  are separated at the reverse proxy; Bearer requests never receive the trusted proxy secret.
- A signed Android `2.0.0` package with version code 21 was built. Its production API/resource, issuer, custom-scheme
  callback and HTTPS App Link host were inspected from the generated build and manifest. Signature v2/v3, artifact
  SHA-256 and the public Digital Asset Links package/certificate binding were verified.
- The complete non-database test run has 174 cases: 151 pass, 23 PostgreSQL-dependent cases skip without an explicit
  test database, and none fail. The legacy importer typecheck and all 15 focused tests pass. Production API/Worker
  readiness, OIDC client recognition, browser/native auth routing and App Links all pass deployment smoke checks.
- A catalog-only production migration inventory completed without exporting row payloads. Health and Ledger remain
  unchanged. The first full Health snapshot correctly refused an opaque provider cursor credential; the exporter
  now supports only a code-reviewed `excluded_runtime_state` allowlist and carries that exclusion through mapping
  review and audit. Exporting sensitive business rows still requires explicit operational authorization, followed
  by reviewed owner mappings, full source mappers, an isolated restore drill and final reconciliation.
- Remaining acceptance depends on external systems rather than hidden source completion: an installed Android device
  must complete browser callback, Keystore/process-death, Health Connect, Samsung and BLE runs; a verified NDJSON
  Agent Runtime, OCR/transcript processor and route provider must be selected and configured before those optional
  integrations can be claimed as production-available.

## Fixed-SHA audit plan follow-up (2026-09-13)

- The independent `10933ce` audit was rechecked against the later native delivery source rather than accepted as a
  current-state checklist. Confirmed defects were fixed: meal workspace queries now use the bounded, domain-filtered
  `life.search` contract and its cursor; the Library root retains and appends its cursor; review metrics and coverage
  preserve actual values and link supported evidence back to records; Today and Health show real weight/steps/sleep
  states instead of a fact count or fabricated zero.
- Refund capture now selects a visible transaction and leaves currency validation to the existing exact CNY refund
  contract; foreign refunds remain explicitly unavailable instead of being converted silently. A manual meal accepts
  multiple food rows with optional positive decimal quantity/unit pairs and omits unknown nutrition. Single-file PDF
  shares have an explicit MIME entry.
- Travel initialization now honors `?trip=…`, treats a later blank selection as the user's location-collection choice,
  and fences late workspace responses by request sequence. Android read DTOs ignore additive unknown response fields
  while command inputs remain strict. Health Connect declares background read and requests it only when the provider
  reports the feature; denial keeps foreground manual sync available.
- Generated contracts, dependency boundaries, every TypeScript typecheck and the complete non-PostgreSQL suite pass
  (`151` pass, `23` database-gated skips, `0` failures). Android production-policy checks pass (`13` policy and `117`
  round-state assertions plus command/schema migration checks), and `:app:compileDebugKotlin` passes under JDK 17.
  No signed APK, deployment, production data export or physical-device claim is implied by this source-level audit.

## Samsung Health and Xiaomi scale integration (2026-09-13)

- The Android device layer now ports the reviewed Shadow Health `800af69` protocol baseline into the native Life
  client. Scale 2 `0x181B` stable frames and encrypted S400 MiBeacon frames retain the old AES-CCM decoder,
  low/high-frequency impedance merge, RTC correction, duplicate suppression and compatible body-composition trend
  formula. Android 10/11 location permission and Android 12+ nearby-device permissions are handled explicitly.
- Scale readings are no longer posted directly from a transient Bluetooth callback. Weight, impedance, heart rate
  and optional profile-derived composition are encoded as typed `health.ingest_raw` records and first committed to
  the account-bound encrypted Room queue. The S400 bindkey and optional calculation profile are stored through the
  Android Keystore and do not enter source, server configuration or logs.
- The vendor Samsung Health Data SDK 1.1.0 is compiled from an ignored, reviewed local AAR. All 25 SDK-supported read
  permissions are requested independently, directly readable types are exhausted through page tokens, and aggregate-
  only steps, activity summaries and goals are retained too. Provider UID/source/update metadata and all public fields
  are stored in raw archive revisions, including continuous series, exercise route/log data and swimming intervals,
  with oversized provider payloads split into ordered lossless chunks below the API command limit. Currently unused
  fields can therefore be projected later without recollecting the phone. Equivalent Health Connect
  permissions take precedence only for current step/sleep/exercise/weight projections; the Samsung originals are
  still archived without double counting. Builds without the AAR compile and expose an honest unavailable state.
- Device synchronization is now a first-level surface on Today and Health rather than a Settings-only action.
  Samsung automatically schedules an immediate unique read whenever an authorized user returns to Life. Samsung and
  Xiaomi status persists per account and exposes authorization/scanning, first BLE advertisement, stable reading,
  queued count, upload state, committed result, last weight and timestamp. A completed upload also refreshes the
  visible Health summary instead of requiring the user to find a manual reload path.
- The full Node/PostgreSQL run passes `176/176` with all 34 migrations on a fresh isolated database. Generated
  contracts, dependency boundaries, every TypeScript project, the Web production build, 13 Health policy assertions,
  117 Android round-state assertions, four production envelope validations, Room 5→6 and 6→7 migrations, five
  Xiaomi parser/formula fixtures, Samsung-AAR Kotlin compilation and the no-AAR fallback compilation all pass.
- This closes the source/build/package implementation, not physical-device evidence. No Android device is currently
  attached, so Samsung app authorization/registration, locked-screen scheduling and actual Scale 2/S400 radio capture
  still require installation on the target phone. Historical Health business-row migration also remains a separate
  guarded operation: it needs a restored source snapshot, verified owner→Life subject map and reviewed real-row
  reconciliation; provider cursors, sessions and keys are deliberately not migrated.

## Connected native experience follow-up (2026-09-13)

- Android `2.1.3` adds a searchable all-functions directory and domain-local creation actions, including first-level
  Samsung, Health Connect and Xiaomi scale operations. Empty workspaces keep their task entry points instead of
  becoming dead ends.
- Project, owned-item and review details now have owner-scoped exact-ID reads and independent loading, retry and
  unavailable states. Meal/payment and purchase/owned-item relations retain typed identifiers, render as navigable
  links and offer context-prefilled refund or owned-item actions instead of requiring users to copy internal IDs.
- The daily meal editor now uses removable food rows with explicit quantity and common-unit controls while retaining
  multiline paste as an advanced option. Correction reasons are optional in the UI and receive an explicit audit
  default at the repository boundary.
- Queued writes no longer trigger a knowingly stale immediate reload. The encrypted queue exposes verified committed
  receipts; the ViewModel detects every newly committed command even when reconciliation finishes out of order,
  replaces the provisional receipt and invalidates Today, Timeline, the active
  workspace, Planning or Library according to the committed capability. Assistant receipts use the same refresh path.
- The current delivery does not label every aggregate summary as a complete feature. Dedicated recipe, health-plan,
  recurring-plan, shopping-list/map/budget management screens, multi-destination sharing, attachment previews and
  object-scoped assistant conversations remain explicit product increments requiring their own read/write contracts
  and scenario acceptance; their current summaries continue to be read-only.

## Native Health and Meals visual workspace follow-up (2026-09-13)

- Android Health is no longer a generic record list. Its native workspace now presents a real 90-day weight chart,
  selectable body-composition trends, period deltas, source-labelled measurement history, activity and sleep cards,
  fixed module navigation, and compact Samsung/Health Connect/Xiaomi status. Missing values remain visibly missing;
  the UI does not invent a health score, nutrition target, sleep stage or causal conclusion.
- Android Meals now groups the selected day by meal, totals only food rows with recorded nutrition, labels incomplete
  coverage and estimates, exposes meal-plan/shopping context, and shows authenticated protected meal-photo previews.
  The bounded meal read adds optional source preview metadata without exposing bytes publicly or breaking older API
  responses. Migrated `legacy_health_photo` assets and new `meal_photo` sources share the same protected preview path.
- Generated contracts, relevant TypeScript projects, 139 non-PostgreSQL tests (23 database-gated skips), the isolated
  full PostgreSQL Life journey, 130 Android Health policy/round assertions, four production envelope checks, Room
  migration checks and Android `:app:compileDebugKotlin` pass. No APK, deployment, production write or physical-device
  claim is implied by this UI increment.

## Native visual workspace completion follow-up (2026-09-13)

- The Android root experience now follows the fixed `Today / Records / Assistant / Plans / Library` information
  architecture. Today presents one primary context, four stable Health/Money/Travel/Items entrances, truthful lightweight
  state, quick capture, upcoming work and compact device status instead of leading with an undifferentiated function list.
- Records now has domain and time filters, grouped visual timeline cards, global result cards and a capture entry that opens
  the complete recorder. Plans now includes a seven-day strip, real agenda actions, project progress, items and traceable
  reviews. Library exposes stable type filters and visually differentiated file, image, link, note and ticket cards.
- Money now has an actual month workspace with currency-scoped bars, entry composition, server-calculated budget progress,
  recurring plans, due occurrences, spending intents and a dedicated details view. It never sums different currencies or
  relabels merchants as authoritative categories.
- Travel now consumes the existing bounded workspace payload instead of reducing it to counts: current/upcoming trips,
  saved places, theme maps, day plans, segments and uploaded tracks are visible. The native map plots only persisted
  coordinates and track points, supports theme-map filtering, and explicitly stays empty when coordinates are absent.
- Items has a dedicated discoverable workspace for owned state, warranty/return attention, events and documents while its
  detail remains the single source of truth. Unsupported facts are not manufactured merely to fill a card or chart.

## Health Connect default-off follow-up (2026-09-15)

- Android now defaults `HEALTH_CONNECT_ENABLED` to `false`. Disabled builds do not enqueue or resume Health Connect
  work, and a previously queued worker exits successfully without reading permissions, creating source-state commands
  or competing with the Samsung direct projection path.
- Today, Health, Settings and the searchable function directory omit Health Connect actions and status when disabled.
  Historical Health Connect records keep their factual provenance labels, but stale source/cursor state no longer
  contributes to the visible device-attention count.
- Samsung Health direct sync and Xiaomi scale reception remain visible and operational. Both default-off and explicit
  opt-in builds compile with the reviewed Samsung Health Data SDK; Android unit tests and the production Health policy,
  round-state, envelope and Room migration checks pass.
