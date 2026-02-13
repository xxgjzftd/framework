# 响应式系统设计（`src/reactive.ts`）

## 1. 模块职责与边界

响应式模块负责三件事：
- 建立可追踪的数据节点（`StoreNode` / `Signal` / `Computed`）。
- 建立和维护依赖图（`track` / `trigger` / `syncObserver`）。
- 管理副作用生命周期（`Scope` / `onDispose` / `dispose`）。

它不负责 DOM，也不负责模板解析。

## 2. 核心数据模型

### `Signal<V>`

- 可调用，返回当前值。
- 维护反向依赖集合：`[OBSERVERS]: Set<Observer> | null`。
- `StoreNode` 与 `Computed` 都是 `Signal`。

### `StoreNode<V>`

- 既是函数（读写值），又是对象（访问子路径）。
- 通过 `Proxy` 统一处理：
  - `apply`：`node()` 读取，`node(next)` 写入。
  - `get`：读取 `node.a.b` 时返回对应子 `StoreNode`。
- 每个节点记录：
  - `PATH`：从根到当前节点的路径。
  - `ROOT`：共享根容器 `{ value }`。
  - `PARENT`：父 `StoreNode`（用于路径级联追踪）。

### `Observer`

- 本质是“可执行作用域”：包含 `callback`、`state`、`SIGNALS`。
- `state` 取值：`SYNCED`、`STALE`、`UNRESOLVED`。
- `SIGNALS` 保存该观察者当前依赖的所有信号。

### `Computed<V>`

- 同时是 `Observer` + `Signal`。
- 惰性计算、缓存值。
- 依赖变化后先标记为过时，读取时才真正同步计算。

### `Scope`

- 生命周期容器，负责管理：
  - 子作用域（`children`）
  - 清理函数（`disposers`）
  - 层级关系（`parent` / `level`）

## 3. StoreNode 读写语义

## 3.1 读取

- `store()`：
  - 调用 `track(store)` 收集依赖（若当前有 `TrackingObserver`）。
  - 返回当前路径值（根值 + `PATH`）。

- `store.a.b()`：
  - `get trap` 创建或复用子节点代理。
  - 最终读取时仍走 `storeNode()`，因此依赖收集是显式的。

## 3.2 写入

- `store(next)`：直接写新值。
- `store((prev) => next)`：函数式写入。
- 若 `prevValue === nextValue`，不触发更新。
- 写入成功后调用 `trigger(storeNode)`。

## 3.3 路径级联依赖

`track` 在追踪当前节点后，会递归追踪 `PARENT`。因此：
- 读取 `store.a.b()` 会同时订阅 `store.a.b`、`store.a`、`store`。
- 替换父对象（如 `store.a({...})`）可正确触发对子路径读者的更新。

## 4. 依赖收集与生命周期

### `runObserver`

每次执行观察者前会先 `dispose(observer)`，然后再运行回调：
- 清理旧依赖，避免“脏订阅”残留。
- 清理旧 `onDispose` 回调，确保副作用成对释放。
- 执行期间设置 `TrackingObserver`，让读取信号自动建边。

### `onDispose`

- 只在当前存在 `ActiveScope` 时生效。
- 注册的清理函数在两种时机执行：
  - 观察者下次重跑前。
  - 作用域被 `dispose` 时。

### `createScope` / `runWithScope`

- `createScope(false)`：挂到当前 `ActiveScope` 下。
- `createScope(true)`：独立作用域，不挂父级。
- `runWithScope(scope, fn)`：执行时把 `ActiveScope` 暂时切到 `scope`。

### `dispose`

- 递归销毁所有子作用域。
- 若目标是 `Observer`：
  - 从每个依赖信号的 `OBSERVERS` 集合中移除自己。
  - 清空 `SIGNALS`，状态重置为 `SYNCED`。
- 执行并清空 `disposers`。

## 5. 状态机与调度

## 5.1 状态定义

- `SYNCED`：当前值与依赖关系已同步。
- `STALE`：确认需要重新执行。
- `UNRESOLVED`：上游可能变了，但当前是否要重跑尚不确定。

## 5.2 `trigger`（Push 阶段）

- 从变更信号向下游遍历依赖：
  - 直接依赖者标记为 `STALE`。
  - 通过 `Computed` 间接依赖者标记为 `UNRESOLVED`。
- 普通观察者加入待执行队列。
- 在 `batch` 中进入 `BatchedObservers`；否则立即 `flushObservers`。

约束：系统中只有 `trigger` 会把观察者从 `SYNCED` 改为非 `SYNCED`。

## 5.3 `syncObserver`（Pull 阶段）

- 对目标观察者向上收集未同步祖先链。
- 从祖先顶端向下同步，保证顺序正确。
- 对 `UNRESOLVED` 观察者：
  - 先递归同步其依赖的 `Computed`，再判断自身是否需要重跑。
- 一旦某祖先变为 `STALE`，执行该观察者并停止向下遍历（其执行会刷新下游）。

## 5.4 `createComputed`

- 初始为惰性：不读取就不计算。
- 读取时若非 `SYNCED`，触发 `syncObserver(computed)`。
- 新旧值不同才 `trigger(computed)`，避免无效传播。
- 内置循环依赖保护：计算过程中再次读取自身会抛错。

## 5.5 `batch` / `flushObservers`

- `batch` 负责合并同一同步阶段的重复触发。
- 嵌套 `batch` 只由最外层负责 flush。
- `flushObservers` 会在批处理中依次 `syncObserver`，保证统一执行语义。

## 6. API 行为契约（面向开发者）

### `createStore`

- 契约：返回可调用的响应式节点，支持路径级子节点访问。
- 关键语义：显式读取追踪、`===` 等值写入不触发、函数式写入可用。
- 测试入口：`docs/testing/reactive.md#createStore`。

### `createObserver`

- 契约：创建副作用观察者；默认立即执行，`lazy=true` 延迟执行。
- 关键语义：每次执行前先清理旧依赖与清理函数。
- 测试入口：`docs/testing/reactive.md#createObserver-和-runObserver`。

### `createComputed`

- 契约：创建惰性、可缓存、可追踪的派生信号。
- 关键语义：仅在读取时计算；值未变化不触发下游。
- 测试入口：`docs/testing/reactive.md#createComputed`。

### `createScope` / `runWithScope` / `dispose` / `onDispose`

- 契约：提供作用域所有权和资源回收。
- 关键语义：父作用域销毁时递归清理子作用域；`detached` 作用域独立。
- 测试入口：`docs/testing/reactive.md#作用域与清理`。

### `batch`

- 契约：在同步上下文内合并多次更新，只在结束时统一同步观察者。
- 测试入口：`docs/testing/reactive.md#batch`。

### `untrack`

- 契约：在回调内临时禁用依赖收集。
- 测试入口：`docs/testing/reactive.md#untrack`。

### `isSignal` / `isComputed` / `isObserver` / `isStoreNode`

- 契约：基于品牌符号做运行时类型判定。
- 测试入口：`docs/testing/reactive.md#类型守卫`。

## 7. 内部不变量（实现必须保持）

- 依赖边双向一致：`signal[OBSERVERS]` 与 `observer[SIGNALS]` 同步维护。
- 观察者重跑前必须清理旧依赖（防止条件依赖残留）。
- `Computed` 只在值变化时向下游传播。
- `UNRESOLVED` 必须先解析依赖再决定是否重跑。

## 8. 已知约束与当前策略

- 等值判断使用 `===`，不做深比较。
- 替换父对象后，旧子节点引用仍可读取旧值快照（预期行为，不自动重绑定）。
- 调度为同步模型，未引入微任务/宏任务优先级队列。

## 9. 与渲染系统协作点

渲染模块主要依赖以下能力：
- `isSignal`：判断 `Renderable` 是否动态。
- `createObserver`：建立 DOM 自动更新副作用。
- `createComputed`：封装 `cond`、`repeat` 等派生渲染值。
- `untrack`：初次解析信号值时避免多余依赖。

对应渲染细节见 `docs/render-design.md`。
