# `reactive.ts` 单元测试规格（TDD）

本文档定义响应式模块的“行为契约 -> 测试用例”映射，配合 `docs/test/policy/guidelines.md` 使用。

## 1. 测试组织建议

- 测试文件：`test/reactive.test.ts`
- 顶层分组：按 API 分组（`createStore`、`createComputed`、`batch` 等）
- 每个 API 至少覆盖：核心路径、边界条件、异常/失败路径、状态迁移

## 2. `createStore`

### 契约

- `store()` 读取当前值。
- `store(next)` 和 `store((prev) => next)` 都可写入。
- 等值写入（`prev === next`）不触发下游观察者。
- 对象/数组支持路径子节点访问与写入。
- 读取子路径会建立父路径依赖（结构响应性）。

### 最小测试集

1. 核心读写：基础值 getter/setter/函数式 setter。
2. 等值不触发：连续写入同值，观察者执行次数不变。
3. 对象路径：`store.a()` 读取，`store.a(v)` 更新。
4. 数组索引路径：`store[1]()` 读取，`store[1](v)` 更新。
5. 结构响应：读取 `store.a.b()` 后，更新 `store.a(...)` 可触发更新。
6. 失败路径回归：替换父对象后，旧子节点引用保持旧值快照。

### 关键断言

- `toBe` 校验值与引用。
- 观察者执行次数使用 `toHaveBeenCalledTimes` 或计数变量。

## 3. `createObserver` 和 `runObserver`

### 契约

- `createObserver(fn)` 默认立即执行一次。
- `createObserver(fn, true)` 延迟执行，初始状态 `STALE`。
- 每次执行前清理旧依赖与旧清理函数。
- 执行时正确设置并恢复 `TrackingObserver`。

### 最小测试集

1. 立即执行与 lazy 行为。
2. 自动依赖追踪：读取的信号变化后触发重跑。
3. 依赖切换：条件分支切换后不再追踪旧信号。
4. 嵌套 observer：父子 `parent/level/children` 关系正确。
5. `runObserver` 异常恢复：回调抛错后 `TrackingObserver` 仍恢复。

## 4. `createComputed`

### 契约

- 惰性求值：未读取前不执行 getter。
- 缓存：依赖不变时重复读取不重复计算。
- 依赖变化后延迟重新计算（读取时触发）。
- 结果值未变化时不触发下游观察者。
- 检测自循环与间接循环依赖并抛错。

### 最小测试集

1. 基础派生值。
2. 惰性 + 缓存。
3. 链式/菱形依赖。
4. 值未变化不触发下游（如 `Math.min` 场景）。
5. 循环依赖异常（自引用、间接引用）。

## 5. 作用域与清理：`createScope` / `runWithScope` / `onDispose` / `dispose`

### 契约

- 非 detached 作用域自动挂载父作用域。
- 父作用域销毁会递归销毁子作用域。
- detached 作用域独立，不随父销毁。
- `onDispose` 注册的函数在重跑前与销毁时执行。

### 最小测试集

1. 挂载与 detached 行为。
2. 父销毁递归清理子作用域 observer。
3. detached 子作用域在父销毁后仍可工作。
4. 多个 `onDispose` 按注册顺序执行。
5. `ActiveScope` 为空时 `onDispose` 无副作用。

## 6. 调度与状态传播：`track` / `trigger` / `syncObserver` / `flushObservers`

### 契约

- `track` 建立双向依赖，并递归追踪 Store 父路径。
- `trigger`：直接依赖标记 `STALE`；经 `Computed` 的间接依赖标记 `UNRESOLVED`。
- `syncObserver`：只在必要时重跑，优先解析 `UNRESOLVED` 依赖。
- `flushObservers`：同步执行传入观察者集合。

### 最小测试集

1. `track` 双向集合建立。
2. `trigger` 的 `STALE/UNRESOLVED` 标记语义。
3. `syncObserver`：
   - `SYNCED` 不重跑
   - `STALE` 会重跑
   - `UNRESOLVED` 且依赖值未变时不重跑
4. 祖先链同步顺序（先祖先再后代）。
5. `flushObservers([])` 空输入安全。

## 7. `batch`

### 契约

- 批内多次更新合并为一次下游同步。
- 嵌套 batch 由最外层统一 flush。
- 异常抛出后恢复 `BatchedObservers`。

### 最小测试集

1. 批内多次写入只触发一次 observer。
2. 嵌套 batch 时机正确。
3. 异常恢复（`BatchedObservers` 回到 `null`）。
4. 返回值透传。

## 8. `untrack`

### 契约

- 回调内读取信号不建立依赖。
- 回调结束后恢复原 `TrackingObserver`。
- 即使抛错也必须恢复上下文。

### 最小测试集

1. 非追踪读取不触发重跑。
2. 部分依赖（一个追踪、一个不追踪）。
3. 抛错恢复 `TrackingObserver`。
4. 返回值透传。

## 9. 类型守卫

覆盖：`isSignal`、`isComputed`、`isObserver`、`isStoreNode`。

最小测试集：
1. 对应响应式对象返回 `true`。
2. 其它响应式对象与普通值返回 `false`。
3. 符号品牌存在性校验（回归防退化）。

## 10. 回归优先级清单

建议长期保留以下回归用例：
- 条件依赖切换后旧依赖不再触发。
- `UNRESOLVED` 在依赖值不变时不重跑。
- 循环依赖抛错文案稳定。
- 替换父对象后旧子节点引用语义保持一致。
