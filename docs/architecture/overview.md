# 框架架构总览（客户端渲染）

## 1. 目标与边界
- 目标：以最小 API 构建可维护、可测试、可追踪的数据到视图更新链路。
- 目标：支持显式依赖追踪、细粒度更新与稳定的同步调度模型。
- 边界：当前仅覆盖 CSR，不包含 SSR、hydration、模板编译和异步优先级调度。

## 2. 模块职责
- `src/reactive.ts`：提供响应式状态、派生计算、副作用、作用域生命周期与调度能力。
- `src/render.ts`：将渲染输入解析为 DOM，并在响应式变化时执行最小化更新。
- `test/*.test.ts`：以行为契约验证以上模块，防止回归。

## 3. 端到端流程
1. 通过 `createStore` / `createComputed` 建立状态与派生关系。
2. 通过渲染入口将结构插入 DOM，并为动态区间建立 observer。
3. 读取 `Signal` 时建立依赖关系，写入时触发状态传播。
4. 调度层在同步批次中合并更新并执行必要 observer。
5. 渲染层根据最新结果执行局部 patch，DOM 收敛到最终状态。

## 4. API 视图
- 响应式 API：状态（`createStore`）、派生（`createComputed`）、副作用（`createObserver`/`watch`）、生命周期（`createScope`/`dispose` 等）、调度（`batch`/`syncObserver` 等）。
- 渲染 API：插入（`insert`）、绑定（`attr`/`prop`/`on`）、控制流（`cond`/`repeat`）。
- 约定：公共 API 以增量兼容为主，内部实现细节不作为外部依赖目标。

## 5. 全局约束
- 依赖收集为显式行为：仅在读取 `signal()` 时建立追踪关系。
- 调度为同步模型：`batch` 合并同一同步阶段内的更新。
- 等值语义默认使用 `Object.is`，部分入口支持自定义比较策略。
- 生命周期以 `Scope` 为所有权边界，清理行为必须可递归收敛。

## 6. 文档地图
- 写新架构文档前，应先阅读：`docs/architecture/policy/writing-guidelines.md`
- 架构总览：`docs/architecture/overview.md`
- 响应式模块设计：`docs/architecture/modules/reactive.md`
- 渲染模块设计：`docs/architecture/modules/render.md`
- 测试总览：`docs/test/overview.md`
- 响应式测试规格：`docs/test/modules/reactive.md`
- 渲染测试规格：`docs/test/modules/render.md`
