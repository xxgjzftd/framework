# 测试文档总览

## 目标

统一测试规范、测试规格与实现用例的映射，支持稳定的测试驱动开发（TDD）。

## 文档分层

- 通用规范：`docs/test/policy/guidelines.md`
- 模块规格：
  - `docs/test/modules/reactive.md`（含架构缺口驱动测试增量 `RCT-*`）
  - `docs/test/modules/render.md`
- 实际测试代码：
  - `test/reactive.test.ts`
  - `test/render.test.ts`
  - `test/utils.test.ts`

## 使用方式

1. 先读通用规范，明确命名、断言和隔离性要求。
2. 再读模块规格，按 API 契约补齐最小测试集与缺口增量项。
3. 最后在 `test/*.test.ts` 实现并维护回归用例。
