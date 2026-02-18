# 响应式系统设计（`src/reactive.ts`）

## 1. 模块职责与边界

### 1.1 职责

- 提供统一的同步响应式运行时，覆盖状态读写、派生计算、副作用执行、作用域清理与批处理调度。
- 保证依赖关系可追踪、更新行为可预测、错误语义可归一。

### 1.2 边界

- 包含：响应式值建模、依赖追踪、变更传播、批处理调度、生命周期管理。
- 不包含：DOM 创建与 patch；渲染职责由 `src/render.ts` 负责。

### 1.3 设计取舍

- 仅在同步区间内提供上下文与调度语义。
- 不承诺异步优先级、时间片或任务队列分层能力。

## 2. 运行时模型

### 2.1 核心实体

- `Signal`：可读响应式值，维护其被哪些 `Observer` 订阅。
- `StoreNode`：可调用、可按路径访问的响应式节点；根节点与子路径节点共享同一数据源。
- `Observer`：副作用执行单元，以 `SYNCED` / `STALE` / `UNRESOLVED` 表达调度状态。
- `Computed`：同时具备 `Signal` 与 `Observer` 属性，仅在被读取时求值并缓存。
- `Scope`：生命周期所有权容器，管理子作用域与清理回调。

### 2.2 依赖图与所有权树

- 运行时维护由 `Signal` / `StoreNode` / `Observer` / `Computed` 组成的依赖图。
- 图中同时维护 `signal -> observers` 与 `observer -> signals` 两类索引，用于传播与清理。
- `Computed` 在依赖图中同时扮演观察者与信号两种角色。
- `Scope` 构成所有权树，与依赖图交叉管理 observer 与 disposer 的生命周期。

### 2.3 观察者状态机

- `SYNCED`：状态已收敛，不需要重跑。
- `STALE`：已确认需要重跑。
- `UNRESOLVED`：是否重跑取决于上游 `Computed` 的解析结果。

合法转移：
- 语义变更传播后，观察者可从 `SYNCED` 进入 `STALE` 或 `UNRESOLVED`。
- 上游解析后，`UNRESOLVED` 仅可收敛到 `STALE` 或 `SYNCED`。
- 观察者完成一次有效执行后，状态应收敛到 `SYNCED`。

## 3. 核心流程

### 3.1 读写与依赖收集

1. 创建 `StoreNode` 时，建立可追踪读取与可触发写入的响应式源。
2. 读取 `Signal` 或 `StoreNode` 时，由 `track` 建立 `signal -> observer` 与 `observer -> signal` 双向依赖关系。
3. 写入仅在相等判定为“已变化”时触发传播。

### 3.2 传播与调度

1. 触发更新时，由 `trigger` 将直接依赖标记为 `STALE`，并将经 `Computed` 传播的依赖标记为 `UNRESOLVED`。
2. 同一同步阶段内，`batch` 去重并合并 observer 执行计划。
3. 调度排空时，`syncObserver` 先解析上游依赖，再决定是否执行当前 observer，避免不必要重跑。

### 3.3 执行与清理

1. 执行 `runObserver` 前，先清理旧依赖与旧 disposer。
2. 执行完成后，重建本轮实际读取对应的依赖关系。
3. `dispose` 递归清理作用域并断开依赖关系。

## 4. API 合同（分组）

### 4.1 Stable

- `createStore(source, options?)`：创建响应式根节点并返回 `StoreNode`。
  - 约束：根写入使用 `options.equals`（默认 `Object.is`）；子路径写入使用 `Object.is` 判断是否变化。
- `createComputed(getter, init?, options?)`：创建惰性派生值并按需缓存结果。
  - 约束：仅在结果语义变化时触发下游传播。
- `createObserver(callback, lazy?)`：创建副作用 observer。
  - 约束：默认立即执行；`lazy=true` 时延迟首次执行。
- `watch(source, callback, options?)`：监听 `source` 变化并按条件回调。
  - 约束：`immediate=true` 时首次求值后立即回调一次；变化判定受 `equals` 控制。
- `createScope(detached?)`：创建作用域并管理所有权关系。
  - 约束：`detached=false` 且存在活动父作用域时自动挂载到父作用域。
- `runWithScope(scope, callback)`：在指定作用域内执行同步逻辑并恢复上下文。
  - 约束：上下文绑定仅覆盖同步区间。
- `onDispose(disposer)`：向当前活动作用域注册清理函数。
  - 约束：仅在存在活动作用域时生效；否则为 no-op。
- `dispose(scope)`：递归销毁作用域并执行清理。
  - 约束：先断开依赖再执行清理函数，并在收集后统一抛出聚合错误。
- `batch(callback)`：合并同一同步阶段内的 observer 执行。
  - 约束：应去重 observer；异常按聚合语义上抛。
- `untrack(callback)`：在同步区间内临时禁用依赖追踪。
  - 约束：仅在回调执行期间禁用追踪，结束后恢复先前追踪上下文。
- `peek(signal)`：读取当前值且不建立依赖。
  - 约束：等价于以 `untrack` 包裹一次读取。
- `isSignal(value)`：判断值是否满足 `Signal` 运行时语义。
- `isComputed(value)`：判断值是否满足 `Computed` 运行时语义。
- `isObserver(value)`：判断值是否满足 `Observer` 运行时语义。
- `isStoreNode(value)`：判断值是否满足 `StoreNode` 运行时语义。

### 4.2 Advanced

- `runObserver(observer)`：强制执行指定 observer 并重建其依赖关系。
  - 使用前提：调用方应确保该 observer 属于当前响应式图并允许立即执行副作用。
  - 风险：误用可能导致重复副作用执行，或执行时序与默认调度不一致。
- `track(signal)`：手动建立“当前追踪 observer -> signal”订阅关系。
  - 使用前提：仅在存在活动追踪 observer 时调用才有意义。
  - 风险：误用可能造成额外依赖边，进而引发过度重跑。
- `trigger(signal)`：手动触发信号传播并推动下游 observer 入队。
  - 使用前提：调用方应确认该 signal 的可观察值已发生语义变化。
  - 风险：误用可能造成无效调度放大，或破坏预期更新节奏。
- `syncObserver(observer)`：将 observer 从当前状态收敛到最新状态。
  - 使用前提：调用方应理解 `UNRESOLVED` 解析规则与祖先链执行顺序。
  - 风险：误用可能绕过批处理节奏，导致性能退化或时序复杂化。

### 4.3 Internal

- 符号键：`ROOT`、`PATH`、`VALUE`、`SELF`、`PARENT`、`CHILDREN`、`OBSERVERS`、`SIGNALS`。
  - 约束：外部代码不应依赖这些键的命名、可见性或存在性。
- 运行时上下文：`ActiveScope`、`TrackingObserver`、`BatchedObservers`。
  - 约束：外部代码不应读取、写入或缓存这些上下文状态。
- Internal 条目仅用于实现协作，不应作为业务侧稳定依赖目标。

### 4.4 公共类型契约

- `Signal<V>`：`() => V` 读取接口与订阅集合语义。
- `StoreNode<V>`：`Signal<V>` 的可写路径化扩展，支持函数式 `Setter`。
- `Observer`：扩展 `Scope`，持有 `callback`、依赖集合与 `state`。
- `Computed<V>`：满足 `Observer & Signal<V>` 的复合契约。
- `Scope`：提供 `parent`、`children`、`disposers`、`level` 生命周期元数据。
- `Getter<V>`：无副作用读取函数 `() => V`。
- `Setter<V>`：值或函数式更新器写入接口。
- `EqualityFn<V>`：`(prev, next) => boolean` 相等判定契约。
- `ComputedGetter<P, N extends P = P>`：基于前值的派生计算函数。
- `WatchOptions<V>`：`watch` 的 `immediate` 与 `equals` 可选约束。
- `ObserverState`：公开观察者状态枚举。
  - 约束：使用方应依赖枚举语义，不应推断内部调度实现细节。

## 5. 不变量与错误语义

### 5.1 运行时不变量

- 依赖关系保持双向一致：若存在 `observer -> signal` 依赖，则必须存在对应 `signal -> observer` 订阅，反之亦然。
- `Observer` 每次重跑前先清理旧依赖；重跑后依赖集合应精确反映本次执行实际读取。
- `Computed` 仅在结果发生语义变化时触发下游；未变化时下游不应被唤起。
- 单次排空轮次内同一 observer 不应被重复执行（去重语义）。
- `dispose` 应尽力执行全部 disposer，不得因单个 disposer 失败提前中断同作用域后续清理。

### 5.2 错误触发与聚合规则

- 排空迭代次数超过 `MAX_FLUSH_ITERATIONS` 时，应终止本轮并抛错。
- `dispose` 期间收集到的错误应在清理完成后统一聚合抛出。
- `batch` 回调异常与排空异常应允许合并为 `AggregateError` 上抛。
- `Computed` 自循环或间接循环读取时应抛出循环依赖错误。

### 5.3 抛错后的系统保证

- 调度与追踪上下文在抛错后应恢复到可继续执行状态，不应污染后续批次。
- 作用域清理在抛错后应保持“已执行清理结果”可见，不应出现部分回滚状态。

## 6. 协作关系

### 6.1 与渲染系统

- 渲染层应通过 `createObserver` 绑定动态区间。
- 渲染层应通过 `isSignal` 与 `isStoreNode` 选择分流策略。

### 6.2 与测试资产

- 行为规格映射：`docs/test/modules/reactive.md`。
- 主要用例路径：`test/reactive.test.ts`。
- 本文档只描述架构与行为合同，不展开测试实现细节。

## 7. 已知限制与非目标

- `runWithScope` 与 `untrack` 仅在同步区间内保证语义，不应跨 `await` 自动传播上下文。
- `batch` 仅合并执行，不提供事务回滚；回调已产生的副作用在抛错后不会自动撤销。
- 直接改写 `store()` 返回对象属于非目标行为，调用方不应依赖其触发响应式更新。
- 当前实现仅提供同步批处理调度，不应推断存在优先级、时间片或任务队列分层能力。
