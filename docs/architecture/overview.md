# 框架架构设计（客户端渲染）

## 1. 模块职责与边界

本框架当前仅覆盖客户端渲染（CSR）场景，目标是用原生 TypeScript/JavaScript API 构建可维护的响应式 UI。

边界如下：
- 包含：响应式状态管理、派生计算、副作用调度、DOM 渲染与最小化更新。
- 不包含：SSR、hydration、模板编译、TSX 语法糖、异步优先级调度器。

## 2. 核心概念

- `Signal`：可读取的响应式值（`StoreNode` 和 `Computed` 都是 `Signal`）。
- `Observer`：订阅信号并执行回调的观察者。
- `Scope`：生命周期所有权容器，管理清理函数与子作用域。
- `Renderable`：渲染输入联合类型（文本、节点、数组、信号等）。
- `VNode`：渲染内部轻量节点描述（`Node | null | string`）。

## 3. 工作流程

端到端数据流：
1. `createStore` / `createComputed` 建立状态图。
2. `insert` 将 `Renderable` 解析并完成首次 DOM 插入。
3. 动态区块通过 `active` 建立 observer。
4. 状态变更触发 `trigger`，观察者进入 `STALE/UNRESOLVED`。
5. `syncObserver` 按依赖关系同步执行必要观察者。
6. 渲染观察者执行 `resolve + patch`，将旧节点列表更新为新节点列表。

## 4. API 设计

按职责分两层：

响应式 API（`src/reactive.ts`）：
- 状态：`createStore`
- 派生：`createComputed`
- 副作用：`createObserver`、`watch`
- 调度：`batch`、`untrack`、`peek`
- 生命周期：`createScope`、`runWithScope`、`onDispose`、`dispose`

渲染 API（`src/render.ts`）：
- 结构插入：`insert`
- 属性绑定：`attr`、`prop`
- 事件绑定：`on`
- 渲染控制：`cond`、`repeat`

补充说明：
- `reactive` 文档已明确 `Stable/Advanced/Internal` 分级，并提供逐项 API 审计矩阵。

## 5. 与其它系统协作点

- 响应式系统为渲染系统提供依赖追踪、调度和生命周期能力。
- 渲染系统通过 `createObserver` 驱动 DOM 自动更新。
- 测试系统（Vitest + happy-dom）验证上述行为契约与回归语义。

## 6. 不变量与约束

- 依赖收集是显式的：只有调用 `signal()` 才会建立依赖。
- 更新默认同步完成，`batch` 仅合并同一同步阶段执行。
- Store 写入默认使用 `Object.is` 判等，根节点可配置自定义比较器。
- `repeat(StoreNode<T[]>)` 当前实现为索引缓存策略，`keyFn` 仅用于普通信号列表分支。

## 7. 测试映射与阅读路径

文档映射：
- 响应式设计：`docs/architecture/modules/reactive.md`
- 渲染设计：`docs/architecture/modules/render.md`
- 测试总则：`docs/test/policy/guidelines.md`
- 响应式测试规格：`docs/test/modules/reactive.md`
- 渲染测试规格：`docs/test/modules/render.md`

推荐阅读：
1. `docs/architecture/overview.md`
2. `docs/architecture/modules/reactive.md` 或 `docs/architecture/modules/render.md`
3. 对应的 `docs/test/modules/*.md`

## 8. 已知限制与演进方向

已知限制：
- 仅 CSR。
- 无模板编译与语法糖层。
- 无异步任务优先级调度。

演进方向：
- 明确 public/internal API 分级治理。
- 在保持最小 API 前提下补齐高频场景抽象。
- 基于“架构缺口驱动测试增量”推进严格 TDD。
