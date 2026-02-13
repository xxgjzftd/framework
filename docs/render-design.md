# 渲染系统设计（`src/render.ts`）

## 1. 模块职责与边界

渲染模块负责把 `Renderable` 映射到真实 DOM，并在信号变化时最小化更新。

它不做的事情：
- 不做模板编译。
- 不做虚拟 DOM 全量树 diff。
- 不做 SSR/hydration。

## 2. 核心类型

### `Renderable`

```ts
 type Renderable =
   | boolean
   | Node
   | null
   | number
   | Renderable[]
   | Signal<Renderable>
   | string
   | undefined
```

语义：
- `string`/`number`：文本。
- `Node`：真实节点直接使用。
- `null`/`undefined`/`boolean`：不渲染内容。
- `Renderable[]`：递归展开。
- `Signal<Renderable>`：动态渲染区块。

### `VNode`

```ts
type VNode = Node | null | string
```

`VNode` 是渲染内部的轻量描述：
- `string`：延迟文本节点创建。
- `null`：延迟注释占位符创建。
- `Node`：可直接复用现有节点。

### `ResolveResult`

```ts
interface ResolveResult {
  nodes: VNode[]
  pending: [Signal<Renderable>, number, number][]
}
```

`pending` 表示“待激活信号 + 它对应的节点区间”。
区间格式为 `[signal, startIndex, count]`。

## 3. 渲染管线

整体流程：
1. `insert` 调用 `resolve(renderable)` 得到 `VNode[] + pending`。
2. `VNode` 经 `real` 实体化为 DOM 后插入父节点。
3. 对每个 `pending` 信号调用 `active` 建立响应式绑定。
4. 后续信号变化时，`active` 内执行 `resolve + patch`。

## 4. `resolve`：纯解析阶段

`resolve(renderable, hold = false)` 只负责结构展开，不创建 DOM 节点。

分支语义：
- 空值/布尔值：返回空节点（`hold=true` 时返回 `[null]`）。
- 字符串/数字：返回字符串 `VNode`。
- `Node`：原样返回。
- 数组：递归展开并合并；修正 `pending` 索引偏移。
- `Signal`：
  - 通过 `untrack(() => signal())` 读取当前值。
  - 对读取结果做 `resolve(..., true)`。
  - 把当前信号加入 `pending`。

### `hold` 不变量

当 `hold=true` 时，返回结果至少有一个节点描述。目的是保证后续 `patch` 一定有旧节点锚点可用。

## 5. `insert`：首渲染入口

`insert(renderable, parent, anchor?)` 执行三步：
- 解析：`resolve`。
- 实体化：`real`。
- 插入：`parent.insertBefore(node, anchor)`。

随后遍历 `pending`，按区间切片节点并 `active(signal, slice)`。

## 6. `active`：动态区块绑定

`active(signal, nodes)` 为该信号创建观察者：
- 首次运行只读取信号，不 patch（初始 DOM 已插入）。
- 后续每次变化：
  1. `resolve(value, true)`
  2. `nodes = patch(nodes, nextVNodes)`
  3. 对新 `pending` 递归调用 `active`

这样可支持“信号内部再嵌套信号”的动态结构。

## 7. `patch`：最小化 DOM 更新

`patch(oldNodes, newVNodes)` 采用三阶段：

### 阶段 1：构建目标节点列表（尽量复用）

对每个新 `VNode` 按顺序尝试：
- 相同 `Node` 引用直接复用。
- 同索引位置节点可复用（`reuse` 判定）。
- 从剩余旧节点池中寻找可复用节点。
- 否则调用 `real` 创建新节点。

### 阶段 2：移除未复用旧节点

旧节点池剩余项全部移除。

### 阶段 3：调整顺序

倒序遍历目标列表，按 `insertBefore` 把节点移动到正确位置，以减少移动次数。

## 8. `reuse` 与 `real`

### `reuse(old, nu)`

仅处理可安全原位复用的两类：
- 注释节点 `<-> null`。
- 文本节点 `<-> string`（必要时更新 `textContent`）。

### `real(vnode)`

- `null` -> `document.createComment('')`
- `string` -> `document.createTextNode(...)`
- `Node` -> 原样返回

## 9. 对外 API 契约

### `insert`

- 契约：把任意 `Renderable` 挂到父节点，并让信号区块自动更新。
- 关键语义：支持锚点；支持嵌套数组/嵌套信号；空值不输出可见内容。
- 测试入口：`docs/testing/render.md#insert`。

### `attr`

- 契约：设置 HTML attribute（支持静态值和信号）。
- 关键语义：
  - `false/null/undefined` -> 移除属性
  - `true` -> 空字符串属性
  - 字符串 -> 常规设置
- 测试入口：`docs/testing/render.md#attr`。

### `prop`

- 契约：设置 DOM property（支持静态值和信号）。
- 关键语义：直接对 `el[key]` 赋值，适合 `value`、`checked` 等。
- 测试入口：`docs/testing/render.md#prop`。

### `on`

- 契约：注册事件监听，并在所属作用域销毁时自动移除。
- 关键语义：依赖响应式 `onDispose` 生命周期。
- 测试入口：`docs/testing/render.md#on`。

### `cond`

- 契约：条件渲染封装。
- 关键语义：
  - 静态条件：直接返回分支值。
  - 信号条件：返回 `createComputed`，随条件变化切换分支。
- 测试入口：`docs/testing/render.md#cond`。

### `repeat`

`repeat` 根据输入类型有三种策略：

1. 非信号数组：一次性 `map` 渲染。
2. `StoreNode<T[]>`：索引缓存策略。
3. 普通信号数组：`key` 缓存策略。

#### StoreNode 分支（索引缓存）

- 为每个索引创建独立子作用域与节点条目。
- 列表变短时销毁尾部条目；变长时创建新条目。
- 项内字段变化通过 `StoreNode` 细粒度更新。

当前实现约束：
- 该分支目前不使用 `keyFn`。
- 更适合“尾部增删 + 项内属性更新”；不以重排场景为主要目标。

#### 普通信号分支（key 缓存）

- 通过 `keyFn(item, index)` 管理节点缓存。
- 支持按 key 复用节点、删除无用节点、处理顺序变化。

测试入口：`docs/testing/render.md#repeat`。

## 10. 关键不变量

- 动态区块节点数组不能为空（由 `hold` 保证）。
- `pending` 使用索引区间，不保存节点引用，便于 `patch` 后直接切片。
- 观察者和条目作用域必须可回收，避免事件/副作用泄漏。

## 11. 与响应式模块协作点

渲染模块依赖响应式能力：
- `isSignal` / `isStoreNode`：分支策略选择。
- `createObserver`：动态区块更新。
- `createComputed`：`cond` 与 `repeat` 的派生结果。
- `createScope` / `runWithScope` / `dispose` / `onDispose`：条目生命周期管理。
- `untrack`：初值解析时避免错误依赖。
