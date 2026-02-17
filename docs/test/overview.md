# 测试文档总览

## 1. 目标
- 建立统一的测试文档入口，明确“文档写作规范、测试编码规范、模块测试规格、测试实现”之间的关系。
- 让测试文档直接服务于 TDD：先定义覆盖义务，再落地测试代码。

## 2. 文档分层
- 文档写作规范：`docs/test/policy/writing-guidelines.md`（规定测试文档怎么写）。
- 测试编码规范：`docs/test/policy/guidelines.md`（规定测试代码怎么写）。
- 模块测试规格：`docs/test/modules/*.md`（定义每个模块必须覆盖的行为）。
- 测试实现：`test/*.test.ts`（可执行用例与回归集合）。

## 3. 使用流程
1. 先读 `docs/test/policy/writing-guidelines.md`，确定测试文档结构与交付标准。
2. 再读 `docs/test/policy/guidelines.md`，确定测试代码命名、断言与隔离规范。
3. 编写或更新 `docs/test/modules/*.md`，明确覆盖义务与 DoD。
4. 在 `test/*.test.ts` 实现并维护用例，持续对齐模块测试规格。

## 4. 模块测试文档最小模板
- 范围与非范围：界定测试对象和排除项。
- 用例组织：与测试文件 `describe` 结构保持一致。
- API 最小覆盖矩阵：逐个 API 说明最小必测行为。
- 跨 API 场景：覆盖模块内部关键协同行为。
- 回归清单：长期保留的高风险回归场景。
- 完成标准（DoD）：判定模块测试规格可交付。

## 5. 阅读顺序
1. `docs/test/overview.md`
2. `docs/test/policy/writing-guidelines.md`
3. `docs/test/policy/guidelines.md`
4. 对应模块规格（如 `docs/test/modules/reactive.md`）
5. 对应测试实现（如 `test/reactive.test.ts`）
