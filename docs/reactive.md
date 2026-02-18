# 响应式系统说明（`src/reactive.ts`）

本文面向项目参与者（人类或 AI），用于快速建立同一套心智模型，并作为后续开发的行为基线。

## 1. 目标与边界

- 目标：提供可组合的细粒度响应式能力（状态、派生、观察、副作用清理）。
- 调度模型：同步调度；多次更新通过 `batch` 合并。
- 依赖模型：运行时自动收集依赖（`track`），按依赖图失效传播（`trigger`）。
- 生命周期模型：基于 `Scope` 组织所有权和清理。
- 非目标：不提供异步上下文自动传播（跨 `await` 不保留 tracking/scope 上下文）。

## 2. 核心抽象

| 抽象 | 职责 | 关键约束 |
| --- | --- | --- |
| `Signal<V>` | 可被读取并被观察的值源 | 本质是函数；读取时可参与依赖收集 |
| `StoreNode<V>` | 路径级状态节点（根或子路径） | 读取 `node()`，写入 `node(value)`；属性访问返回子路径节点 |
| `Observer` | 副作用执行单元 | 每次执行前会清理旧依赖；有状态机（`ObserverState`） |
| `Computed<V>` | 惰性、缓存的派生值 | 同时是 `Observer + Signal`；读取时按需重算 |
| `Scope` | 生命周期容器 | 管理子 scope 和清理函数；`dispose` 时递归销毁 |

## 3. 运行机制（读/写/调度）

1. 读：在 observer/computed 执行期间读取 signal，会通过 `track` 建立依赖边。
2. 写：写入 store 后先做相等性判断；值变化时触发 `trigger`。
3. 失效传播：`trigger` 将直接依赖标记为 `STALE`，经 computed 传播为 `UNRESOLVED`。
4. 调度：普通 observer 进入批处理队列，由 `batch` 统一排空。
5. 同步：`syncObserver` 在真正执行前会先同步其祖先与相关 computed，避免无效重跑。

## 4. 状态机

| 状态 | 含义 |
| --- | --- |
| `ObserverState.SYNCED` | 已同步，无待处理变更 |
| `ObserverState.STALE` | 明确过期，需要重跑 |
| `ObserverState.UNRESOLVED` | 可能过期，需先解析上游 computed 后再决定是否重跑 |

补充约束：

- `SYNCED -> 非 SYNCED` 只由 `trigger` 驱动。
- observer 执行或被清理后会回到 `SYNCED`。

## 5. API 参考

### 5.1 构建与派生

| API | 职责 | 约束/语义 |
| --- | --- | --- |
| `createStore(source, options?)` | 创建根 store | 根节点写入使用 `options.equals`（默认 `Object.is`）；子路径写入固定使用 `Object.is` |
| `createComputed(getter, init?, options?)` | 创建惰性派生值 | 首次读取前不执行；缓存上次结果；值未变化不触发下游；循环依赖会抛错 |
| `createObserver(callback, lazy?)` | 创建观察者副作用 | 默认立即执行；`lazy=true` 仅创建不执行 |
| `watch(source, callback, options?)` | 监听 source 变化 | 首次仅建立基线；`immediate=true` 首次回调 `prev=undefined`；返回 `Observer`，需 `dispose` 停止 |

### 5.2 调度与执行控制

| API | 职责 | 约束/语义 |
| --- | --- | --- |
| `batch(callback)` | 合并批次更新 | 嵌套 `batch` 共享同一队列；返回 `callback` 返回值；错误会聚合抛出 |
| `runObserver(observer)` | 立即执行 observer | 执行前清理旧依赖和旧清理函数；执行期间收集新依赖 |
| `syncObserver(observer)` | 同步 observer 及依赖链 | 供调度与 computed 读取使用；必要时先同步上游 computed |
| `track(signal)` | 低层依赖收集 | 仅在当前存在 tracking observer 时生效；store 子路径会向父路径递归追踪 |
| `trigger(signal)` | 低层失效传播与入队 | 标记状态并调度普通 observer；支持将 computed 作为输入触发传播 |
| `untrack(callback)` | 临时禁用依赖收集 | 仅对同步区间生效，不跨 `await` |
| `peek(signal)` | 非追踪读取 signal | 等价于 `untrack(() => signal())` |

### 5.3 生命周期与清理

| API | 职责 | 约束/语义 |
| --- | --- | --- |
| `createScope(detached?)` | 创建作用域 | 默认挂到当前 active scope；`detached=true` 为独立作用域 |
| `runWithScope(scope, callback)` | 在指定 scope 中执行代码 | 仅同步执行期间绑定 active scope |
| `onDispose(disposer)` | 注册清理函数 | 无 active scope 时为 no-op |
| `dispose(scope)` | 释放 scope | 递归释放子 scope、依赖连接、清理函数；多错误以 `AggregateError` 抛出 |

### 5.4 类型守卫与公共类型

| API/类型 | 职责 | 约束/语义 |
| --- | --- | --- |
| `isSignal` / `isComputed` / `isObserver` / `isStoreNode` | 运行时类型识别 | 基于内部注册表，不做结构鸭子类型判断 |
| `Getter` / `Setter` / `EqualityFn` / `ComputedGetter` / `WatchOptions` | 公共类型契约 | 用于约束回调形状和比较语义 |
| `ObserverState` | observer 状态枚举 | 与调度、同步流程直接关联 |

## 6. 开发约束（后续开发必须遵守）

1. 需要触发响应式更新时，必须通过 store setter 写入；不要直接改 `store()` 返回对象的内部字段。
2. 需要停止 `watch`/`createObserver` 时，必须 `dispose` 对应 observer 或其所属 scope。
3. callback 内不希望建立依赖时，使用 `untrack` 或 `peek`。
4. 需要批量合并更新时，使用 `batch`；不要依赖“多次同步写入自动合并”。
5. 扩展框架 API 时优先复用现有低层原语：`track`、`trigger`、`runObserver`、`syncObserver`、`Scope` 生命周期。

## 7. 最小示例

```ts
import { createStore, createComputed, createObserver, batch } from './reactive'

const count = createStore(0)
const doubled = createComputed(() => count() * 2)

createObserver(() => {
  console.log('count=', count(), 'doubled=', doubled())
})

batch(() => {
  count(1)
  count(2)
})
```

语义：observer 初次执行一次；批次内两次写入仅触发一次重跑，最终输出基于 `count = 2`。
