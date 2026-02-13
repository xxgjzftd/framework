# 框架设计总览（客户端渲染）

## 1. 目标与边界

本项目是一个前端响应式框架，当前只考虑客户端渲染（CSR）。

核心目标：
- 使用原生 TypeScript/JavaScript API，不引入模板语法或 TSX。
- 保持 API 最小集合，优先覆盖高频场景，不过度抽象。
- 让状态变化到 DOM 更新的链路可追踪、可测试、可推导。

非目标（当前阶段）：
- 不包含服务端渲染（SSR）和同构 hydration。
- 不包含编译期语法糖（如模板编译、宏转换）。
- 不包含异步调度器（更新默认同步执行，`batch` 仅做同步批处理）。

## 2. 设计原则

- 显式依赖：只有执行 `signal()` 才会建立依赖，访问 `signal` 引用本身不追踪。
- 细粒度更新：优先只更新受影响的数据路径与 DOM 区域。
- 统一心智模型：基础状态（Store）与派生状态（Computed）都通过“可调用信号”读取。
- 生命周期可控：副作用、事件监听和列表项资源都要有可回收路径。

## 3. 架构分层

### L1. 响应式核心（`src/reactive.ts`）

职责：
- 构建信号图（`StoreNode` / `Computed` / `Observer`）。
- 维护依赖收集、状态传播和同步执行。
- 提供作用域与清理机制（`Scope`、`onDispose`、`dispose`）。

关键 API：
- `createStore`
- `createComputed`
- `createObserver`
- `batch`
- `untrack`
- `createScope` / `runWithScope` / `dispose` / `onDispose`

### L2. 渲染核心（`src/render.ts`）

职责：
- 将 `Renderable` 解析为内部 `VNode` 描述。
- 首次渲染时插入 DOM，后续通过 `patch` 做最小化更新。
- 对信号渲染建立自动更新绑定（`active` + `createObserver`）。

关键 API：
- `insert`
- `attr`
- `prop`
- `on`
- `cond`
- `repeat`

### L3. 组件组装层（示例：`src/todo.ts`）

职责：
- 只用原生函数 + DOM API + 框架 API 组合业务组件。
- 不依赖模板编译，不依赖运行时魔法。

## 4. 端到端更新链路

1. 通过 `createStore` / `createComputed` 建立状态。
2. `insert` 解析 `Renderable`，插入初始 DOM。
3. 渲染中涉及信号的部分被登记为 `pending`，由 `active` 建立观察者。
4. 状态变更时，`trigger` 标记依赖观察者状态（`STALE` / `UNRESOLVED`）。
5. `syncObserver` 按祖先链与依赖图同步，必要时执行回调。
6. 渲染观察者在回调中执行 `resolve + patch`，把旧节点列表更新为新节点列表。

## 5. API 分层建议

对业务组件开发者，优先使用：
- 响应式：`createStore`、`createComputed`、`batch`
- 渲染：`insert`、`attr`、`prop`、`on`、`cond`、`repeat`

对框架内核开发者，额外关注：
- 调度与图同步：`track`、`trigger`、`syncObserver`、`runObserver`
- 类型与调试符号：`ObserverState`、`isSignal`、`isComputed`、`isObserver`、`isStoreNode`

## 6. 文档拆分与阅读路径

为支持“按角色分工开发 + 单模块测试驱动”，文档拆分为：

- 架构总览：`design.md`（本文件）
- 响应式设计：`docs/reactivity-design.md`
- 渲染设计：`docs/render-design.md`
- 响应式测试规格：`docs/testing/reactive.md`
- 渲染测试规格：`docs/testing/render.md`
- 通用测试规范：`docs/unit-test-guidelines.md`

推荐阅读顺序：
- 响应式开发：`design.md` → `docs/reactivity-design.md` → `docs/testing/reactive.md`
- 渲染开发：`design.md` → `docs/render-design.md` → `docs/testing/render.md`
- 仅写测试：`docs/unit-test-guidelines.md` + 对应模块测试规格

## 7. 当前实现约束（与实现一致）

- `repeat(StoreNode<T[]>)` 分支采用“索引缓存”策略，适合尾部增删和项内属性更新。
- `repeat` 的 StoreNode 分支当前不使用 `keyFn`，`keyFn` 仅在普通信号列表分支生效。
- `createStore` 的变更判断基于 `===`（等值不触发，引用变化触发）。
- 所有更新默认同步完成；`batch` 仅合并同步执行时机，不引入异步队列。
