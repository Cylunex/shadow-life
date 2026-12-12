# 从今天的安排到购物清单、物品和阅读进度

2026-12-12。以下项目用来对照日常操作流程。Life 沿用已有命令、权限和数据模型，无新增外部运行依赖。

## 参考项目与实际改动

| 场景 | 参考 | Life 的实现 |
| --- | --- | --- |
| 找出近期要做的事 | [Vikunja 的近期任务视图](https://vikunja.io/help/dashboard/)按到期日排列待办。[Nextcloud Tasks](https://github.com/nextcloud/tasks#readme)分别维护日期与状态。 | 今天页展开「未来 7 天安排」，可切换至过去 7 天未完成事项。按天合并项目行动、项目中的健康习惯和已生成的周期事项，点击回原项目或原账期。 |
| 按位置找物品和售后凭证 | [Attic](https://getattic.dev/)使用分层位置和组合过滤。[Warracker](https://github.com/sassanix/Warracker#readme)把凭证、保修日期和期限检索放在一起。 | 名称或位置可与退货、保修期限组合检索。数据库先筛选再分页，二维码定位的详情独立于列表，不占下一页名额。 |
| 根据实际库存采购 | [KitchenOwl](https://kitchenowl.org/)连接餐单、食谱和购物清单。[PantryPal](https://github.com/palStack-io/pantrypal-core#readme)结合库存、到期批次和购物需求。 | 有余量的批次优先按到期日排列，可继续加载库存。普通清单核对所有有效批次。按缺口生成的清单保留计算日期和原采购量。 |
| 找回在读内容 | [wallabag](https://doc.wallabag.org/user/interface/)将未读内容与其他资料分开浏览。 | 资料库可叠加全文检索、类型和未读、在读、已读完状态。进度属于特定修订，列表仅传状态与比例。 |
| 从预算查支出 | [Paisa 的分类预算](https://pratap-kute.github.io/paisa/reference/budget/)与 [PennyWise 的月度预算进度](https://f-droid.org/packages/com.pennywiseai.tracker/) | 预算显示剩余或超出金额，按预算月份、币种和分类打开支出。使用已确认的支出原额，退款与收入单列。金额计算保留六位小数，百分比取整数，超支时保留超过 100% 的数字。 |

## 清单数量的含义

假如餐单共需 2 个番茄，已记录可用库存 1 个，普通清单显示总需求 2 个、可用 1 个、缺口 1 个。按缺口生成的清单直接记录需买 1 个，再减一次库存会误报为足够。

[迁移 0081](../../server/database/migrations/0081_shopping_list_quantity_dates.sql)新增两个互斥的可空日期。已有清单的名称和数量无法可靠区分来源，迁移保留原值和空日期。服务升级时需先应用迁移。回滚脚本会移除新增的日期字段。

| 记录 | 读取规则 |
| --- | --- |
| `required_on` 有值 | 创建清单时固定餐单结束日。对待买的定量条目，按本人、同名、同单位汇总到该日仍有效或未填期限的批次。无匹配批次的库存未知，明确为零的库存可计算缺口。 |
| `shortfall_on` 有值 | 保存按该日扣过库存的结果，后续查看不会再次相减。生成时无法核对的数量保持未知。 |
| 两个日期均为空 | 显示原清单数量及核对提示，保留已买、待买和跳过状态。 |

库存列表每页 100 批，名称与期限筛选用于已加载的批次。普通购物清单的核算在数据库中完成，不依赖这些筛选或加载页数。标记买到不会自动入库。

## Web、CLI 和接口边界

- `life.owned_items` 支持 `query`、`state`、`deadline` 和 `offset`。退货窗口为今天至第 7 天，保修为今天至第 30 天，两个端点均计入。已赠予、退回、处置和遗失的物品不列入期限筛选。
- `life.planning_agenda` 可传 `view=open` 和 `offset`，沿用左闭右开的日期范围。仅填日期的行动没有时刻。账单按生效日展示，按 `target.original_due_on` 回到原定月份。未生成的未来期次不会预测或自动创建。项目中的习惯同时要求项目和健康读取权限。
- `life.meal_planning` 的 `stock_offset` 只影响库存批次。普通清单的 `stock_check` 给出可用量和缺口。列表使用偏移量分页，两次读取间若其他设备修改了排序，刷新可重新取得当前顺序。
- `library.records` 支持 `reading_status` 与 `item_types`，切换条件后重置游标。新修订默认未读。原进度可在详情中核对，保存当前修订的进度后会替换原进度。

## 验证入口

- `pnpm check` 校验共享合同、项目边界、类型和测试。
- `pnpm test:full:offline` 在一次性 PostgreSQL 中验证[期限、分页、阅读修订、清单迁移与日程权限](../../server/database/test/planning-and-reading.test.ts)和[食谱缺口](../../server/database/test/stock-recipes.test.ts)。
- `pnpm test:daily:accuracy:offline` 与 `pnpm test:daily:web:offline` 在本机浏览器使用合成数据，覆盖跨月跳转、第 101 件物品和库存批次、清单核算、阅读进度保存及移动宽度。
