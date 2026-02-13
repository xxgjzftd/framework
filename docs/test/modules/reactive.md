# `reactive.ts` 单元测试规格（TDD）

本文档定义响应式模块的测试组织方式与最小覆盖要求，配合 `docs/test/policy/guidelines.md` 使用。

## 1. 文档目标与范围

- 目标：把“行为契约”转为可执行测试用例，支持稳定 TDD。
- 范围：`src/reactive.ts` 的状态、派生、调度、作用域与类型守卫。
- 非范围：DOM 渲染行为（见 `docs/test/modules/render.md`）。

## 2. 测试文件组织

- 测试文件：`test/reactive.test.ts`
- 推荐分组顺序：
  1. 状态与派生：`createStore`、`createComputed`
  2. 观察者与生命周期：`createObserver`、`runObserver`、`createScope`、`dispose`
  3. 调度：`track`、`trigger`、`syncObserver`、`flushObservers`、`batch`、`untrack`
  4. 类型守卫：`isSignal`、`isComputed`、`isObserver`、`isStoreNode`

## 3. 用例优先级分层

### P0（必须）

- 核心契约正确性：读写、依赖收集、触发与同步。
- 生命周期正确性：重跑清理、作用域销毁、依赖解绑。
- 调度正确性：`STALE`/`UNRESOLVED` 状态传播与批处理时机。

### P1（建议）

- 边界与异常：空值、循环依赖、异常恢复、嵌套作用域。
- 复杂依赖图：链式、菱形、祖先链同步。

### P2（回归强化）

- 历史问题固化：条件依赖切换、值未变化不触发下游、旧子节点引用语义。

## 4. API 覆盖矩阵

| API/能力 | 核心断言 | 最小测试集 |
| --- | --- | --- |
| `createStore` | 显式读取追踪、写入触发、路径级响应 | 基础读写、等值不触发、对象/数组路径、父路径替换触发子路径 |
| `createObserver` + `runObserver` | 默认立即执行、lazy 行为、重跑前清理 | 立即/延迟、依赖切换、TrackingObserver 恢复、异常恢复 |
| `createComputed` | 惰性、缓存、值变化才触发下游 | 惰性读取、重复读取不重算、链式/菱形、循环依赖异常 |
| 作用域生命周期（`createScope`/`runWithScope`/`onDispose`/`dispose`） | 所有权正确、销毁递归正确、清理顺序正确 | 挂载与 detached、父销毁对子作用域影响、onDispose 顺序 |
| 调度（`track`/`trigger`/`syncObserver`/`flushObservers`） | 双向依赖一致、状态传播正确、必要时才重跑 | `STALE/UNRESOLVED` 断言、祖先链同步、空输入安全 |
| `batch` | 同步阶段合并触发 | 批内多次更新只执行一次、嵌套 batch、异常恢复 |
| `untrack` | 非追踪读取不建依赖 | 部分依赖、异常恢复、返回值透传 |
| 类型守卫 | 品牌识别正确 | 响应式对象 true、普通值 false、符号品牌存在性 |

## 5. 跨 API 场景（集成语义）

- 条件依赖切换：旧依赖必须被清理，不再触发。
- `UNRESOLVED` 解析：依赖值未变化时观察者不应重跑。
- 祖先链调度：从上游到下游同步顺序保持一致。
- 嵌套 observer：父子关系、level 与销毁行为一致。

## 6. 回归清单（长期保留）

- 条件依赖切换后旧依赖不再触发。
- `Computed` 值不变时下游不触发。
- 自循环/间接循环依赖错误稳定。
- 替换父对象后旧子节点引用语义保持一致。
- `batch` 异常后调度上下文恢复正常。

## 7. 推荐 TDD 执行顺序

1. `createStore` 基础读写与路径语义。
2. `createObserver` + `runObserver` 依赖收集与清理。
3. `createComputed` 惰性与缓存。
4. `track/trigger/syncObserver` 状态传播。
5. `batch` 与 `untrack` 调度补齐。
6. 作用域生命周期与类型守卫。
7. 最后补回归清单并固定。

## 8. 完成标准（DoD）

- P0 用例全部覆盖并稳定通过。
- 每个 API 至少包含核心路径 + 关键边界。
- 关键回归项已入库并可重复执行。
- 测试命名、断言风格、隔离性符合 `docs/test/policy/guidelines.md`。