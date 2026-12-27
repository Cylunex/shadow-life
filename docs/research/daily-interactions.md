# 从查看到操作的六条日常路径

这一轮从首页、计划、记录和资料入口走到用户实际要完成的操作。比较 12 个公开项目，沿用 Life 的权限、时区、版本检查和写入回执。试算、查找、复制都在客户端完成。

## 安排与晨评

- [Tday](https://github.com/ohmzi/Tday) 提供跨端个人日程，[CLI Task Manager](https://github.com/Quesillo27/cli-task-manager) 区分今日、逾期与未来窗口。Web [七天安排](../../client/web/src/UpcomingAgenda.tsx)可在整周和某一天之间切换。单日直接查询当天至次日的左闭右开区间，继续携带用户时区和待办条件。切换时取消旧查询、重置页码，避免只在整周第一页中找某一天。Android 已有整周按日筛选，保留其加载更多与返回位置。
- [HabitGrid](https://github.com/aruna09/habitgrid) 用日期格查看记录分布，[JournalApp](https://github.com/danielchalmers/JournalApp) 把感受和日记放在一起。[晨评](../../client/web/src/MorningCheckinPanel.tsx)增加未填日期和已有睡眠但没写晨评的筛选。仅写备注、评分为零均算已填。筛选不改变 14 天及每周平均值的分母。Web 在当前页面按起床日期暂存未保存内容，离开页面后清除。Android 在回顾页按同样的条件筛选。

## 买多少与现在值不值得买

- [Simple Grocery List](https://github.com/mrsofiane/simple-grocery-list) 提供过滤和隐藏已办项，[ShoppingList](https://github.com/mabrosim/ShoppingList) 支持导出与分享。[购物清单](../../client/web/src/ShoppingListCard.tsx)按名称查待买项，可隐藏库存已足够的行。点击「复制采购缺口」仅复制当前筛选下尚需采购或需要核对的名称与数量，不发送给其他人。
- [PriceGrab](https://github.com/mablanco/pricegrab) 按单位对比不同包装，[Unit Price Checker](https://github.com/garytalbot/unit-price-checker) 支持多包装比价。[常购价](../../client/web/src/PurchasePrices.tsx)在同款、同币种、同基本单位及同计价方式下试算。输入所有包装的合计价格、每份含量和份数。重量按克输入、按千克比较，容量按毫升输入、按升比较，按件比较时数量须为整数。最终单价四舍五入到六位小数，与历史对照精度一致。试算不会生成订单或库存。

| 采购事实                            | 复制内容                  |
| ----------------------------------- | ------------------------- |
| 餐单需要 3 份，已知库存有 2 份      | 复制缺口 1 份             |
| 生成时已经扣过库存，清单写明缺 1 份 | 复制 1 份，避免再次扣减   |
| 库存未知，计划量为 3 份             | 标明计划 3 份、待核对库存 |
| 数量未知                            | 仅标明名称和待核对数量    |
| 已买、跳过或库存足够                | 从复制结果中排除          |

## 出行与阅读

- [Travel Packing List](https://github.com/flanzana/travel-packing-list) 和 [Veyro Pack](https://github.com/egr-meister/veyro-pack) 提供行李准备和模板复用。[旅程清单](../../client/web/src/TravelChecklist.tsx)可按名称、备注与状态组合查找。粘贴 Markdown 清单时先去掉复选框和项目符号，再按全半角、空格和大小写去重。即使上次已打勾，本次仍按待准备加入。复制仅包含筛选出的待准备名称，备注和已备好项留在原处。
- [Readest](https://github.com/readest/readest) 的书内查找与 [Foliate](https://github.com/johnfactotum/foliate/releases) 的前后匹配跳转启发了[正文查找](../../client/web/src/ReaderText.tsx)。搜索当前修订的文字正文，按字面匹配，忽略大小写，循环定位。Web 按 Enter 定位、再次按 Enter 到下一处，Shift+Enter 到上一处，Esc 清除。Android 跨长段分块的命中会在两段分别高亮。查找不会改动阅读进度、原始文字或历史批注。

## 验证入口

- [Web 单元测试](../../client/web/test/list-tools.test.ts)覆盖缺口、试算精度、清单去重和正文偏移。
- [日常准确性](../../scripts/test-daily-accuracy-offline.mjs)覆盖单日窗口、复制受限时的手动复制、阅读修订、行李筛选和多包装比价。[健康工作台](../../scripts/test-wellness-offline.mjs)覆盖晨评切日、零分、提交中续写与并发更正。
- Android 在 shadow-app 的 LifeListToolsTest、LifePlanningBrowseTest 与 Life 模块回归中验证。移动端使用系统剪贴板，网页无法调用剪贴板时提供可选中的纯文本。
