# 心愿清单、餐食模板与不适记录

本轮对照 12 个开源项目的公开说明，检查了三条需要隔几天再回来继续操作的流程。以下取舍基于 Life 现有数据结构和权限，没有引入外部服务或迁移用户数据。

## 未定日期的心愿也能找回

[django-wishlist](https://github.com/pigmonkey/django-wishlist) 关注私人待购清单，[Wilik](https://github.com/joostvanopdorp/wilik) 展示每项的价格等信息。[OpenWish](https://github.com/mitch-b/OpenWish) 和 [Wishlist](https://github.com/cmintey/wishlist) 展示了与亲友共享清单的场景。Life 只借鉴个人记录、查找和区分购买状态的做法，保持当前用户的数据边界。

原先 Android 新增时允许没有日期，读取却受当月计划快照限制。Web 也缺少独立入口。现在可从 Web「计划 → 心愿清单」或 Android「财务 → 心愿清单」进入。

- 默认查所有日期，支持未定日期、截至今天、本月、状态和名称。日期以调用者传入的当地日期为准。「截至今天」只筛日期，可叠加「想买」查看仍未购买的项目。
- `money.spending_intents` 在服务端先筛选，再分页。`planned_totals` 仅统计当前筛选命中的想买项目，按原币种分别汇总。金额未知的项目单列，零元保留为零。翻页时合计保持完整。
- 例如，心愿预计 150 元，关联实际支出 123.45 元后，原始预算仍能查看，待购合计移除该项，账本仍只有原来的支出。服务端校验支出归属、状态和方向。原支出作废后可重新关联。改回想买时保留账单。

## 用食物找模板，按份量确认

[Calorific](https://github.com/xdpirate/calorific) 的简化记录、[Tally](https://github.com/joecrockett5/tally) 的自定义食物及份量、[Fareloch](https://github.com/JacobStephens2/fareloch) 的食物查找和 [Groly](https://github.com/peterthepeter/groly) 的食谱与餐单提供了不同入口。Life 把复用模板和记录实际摄入分开，归档不会改写过去的餐次。

- 两端在完整模板列表中按名称和食物组合查找，兼容全半角、大小写和连续空格。例如「早餐 燕麦」可以分别命中模板名与食物名。
- 记餐前可查看份量、实吃比例及已知营养。Android 可展开逐项查看，Web 在选择后预览。没有营养值的食物不补零。
- Web「管理模板」可以改名、归档、恢复，Android 在「编辑模板」调整启用状态并保存。归档模板不能直接记餐。保存模板和按模板记餐都使用当前版本。Web 对缺少估算出处的旧数据沿用已有的历史估算提示。

## 按原来的时区补充进展

[Life Notes](https://github.com/sebferrer/life-notes) 的持续记录、[SymDiary](https://github.com/oernster/SymDiary) 的本地症状日记、[Tempo](https://github.com/agateblue/tempo) 的日记和评分、[Megrim](https://github.com/smaegley/megrim) 的单次发作记录提示我们保留每条观察的时间和说明。这里仅整理用户自己的记录。

- Web 原先按空格拆分时间、评分和说明，纯备注中的数字可能落入评分位置。现在可单独填分数、说明或两者。Android 可直接修正一条进展，保存时保留其他进展。两端都以记录时区显示并按时刻回看。
- 最近评分取时间最晚的有分值进展。先记 6 分、再记 0 分、最后补一句话，仍显示最近 0 分、最高 6 分。只有文字时不显示分值。
- 起止时刻齐全时用服务端时长显示完整分钟，不足一分钟单列。日期精度不足时只说明覆盖几个日历日期。无结束日期则显示进行中，避免用当前时刻推算持续时长。
- Web 功能搜索可直达「不适发作记录」与「餐食模板」。Android 的功能目录支持按进展、归档、愿望清单等词搜索。

## 回归入口

- `server/database/test/money-planning-record.test.ts` 验证超过 100 条的筛选、汇总、主体隔离及失效支出。
- `scripts/test-daily-workspaces-offline.mjs` 验证未定日期心愿、已购关联不重复记账、模板查找、归档和恢复。
- `scripts/test-personal-records-offline.mjs` 用洛杉矶浏览器编辑上海时区记录，核对数据库保存值和回读结果。
- Android 的 `LifeFinanceTest`、`LifeValueDisplayTest`、`LifeDailyWorkflowTest`、`LifeReviewTest` 覆盖请求、筛选切换、模板匹配和评分时间边界。
