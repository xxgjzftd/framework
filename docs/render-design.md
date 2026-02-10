# 渲染系统内部设计

本文档深入探讨渲染系统的内部机制，涵盖从 `Renderable` 到 DOM 的完整映射流程及关键设计决策。

## 核心类型

### `VNode`

```typescript
type VNode = Node | null | string
```

`VNode` 是渲染系统内部的虚拟节点表示，用于延迟 DOM 节点创建：

- `string`：延迟创建文本节点，仅在无法复用已有文本节点时才实际创建
- `null`：延迟创建注释占位符，用于标记 Signal 在 DOM 中的位置
- `Node`：已有的真实 DOM 节点，无需创建

这种设计避免了在 `resolve` 阶段创建大量随后被 `patch` 丢弃的 DOM 节点。

### `ResolveResult`

```typescript
interface ResolveResult {
  nodes: VNode[]
  pending: [Signal<Renderable>, number, number][]
}
```

`resolve` 的返回结果，包含两部分：

- **nodes**：扁平化后的虚拟节点列表
- **pending**：待激活的 Signal 列表，每项为 `[signal, startIndex, count]`，表示该 Signal 对应 `nodes` 中从 `startIndex` 起、长度为 `count` 的区间

`pending` 采用索引而非节点引用，使得 `patch` 后无需遍历修正引用——直接从 `patch` 结果中按索引切片即可。

## 核心流程

### 总体数据流

```
Renderable ──→ resolve ──→ VNode[] + pending
                              │
                    ┌─────────┴──────────┐
                    ▼                    ▼
              real(VNode)          active(signal)
                    │                    │
                    ▼                    ▼
               插入 DOM          createEffect(...)
                                        │
                              signal 变化时触发
                                        │
                                        ▼
                                resolve + patch
                                        │
                              ┌─────────┴──────────┐
                              ▼                    ▼
                         更新 DOM         递归 active(...)
```

### `resolve`: 解析 Renderable

`resolve` 是纯函数，将任意 `Renderable` 递归展开为 `VNode[]`，同时收集其中的 Signal。

**核心行为**：

1. `null` / `undefined` / `boolean` → 空列表（不产生节点）
2. `string` / `number` → 返回字符串（延迟文本节点）
3. `Node` → 直接保留
4. `Array` → 递归解析每个元素，合并结果，调整 `pending` 中的索引偏移
5. `Signal` → 用 `untrack` 读取当前值并递归解析，将 Signal 自身加入 `pending`

**`hold` 参数**：

```typescript
function resolve(renderable: Renderable, hold = false): ResolveResult
```

`hold = true` 时保证结果至少包含一个节点（不足则补 `null` 占位符）。这是 Signal 上下文的核心不变量——`patch` 需要旧节点来确定父元素和插入位置。

两处使用 `hold`：

- `resolve` 的 Signal 分支：解析内部值时传入 `hold = true`
- `active` 中：信号更新后解析新值时传入 `hold = true`

### `insert`: 入口函数

`insert` 是唯一的公开 API，执行三步：

1. 调用 `resolve` 将 `Renderable` 解析为 `VNode[]` + `pending`
2. 将 `VNode[]` 逐个实体化为真实 DOM 节点并插入父元素
3. 对每个 `pending` 中的 Signal，按索引切片取出对应节点，调用 `active` 建立响应式绑定

### `active`: 响应式绑定

`active` 为一个 Signal 建立 `effect`，首次执行时跳过（节点已在 `insert` 中插入），后续每次 Signal 变化时：

1. `resolve(value, true)` 解析新值（`hold` 保证非空）
2. `patch(nodes, vNodes)` 将旧 DOM 更新为新虚拟节点
3. 对新产生的 `pending` Signal，按索引从 `patch` 结果中切片，递归调用 `active`

### `patch`: DOM 差异更新

`patch` 接收旧 DOM 节点列表和新 `VNode` 列表，执行最小化更新：

**阶段 1：构建结果列表，最大化复用**

对每个新 `VNode`，按优先级尝试复用：

1. **相同引用**：新节点是真实 `Node` 且存在于旧列表中，直接复用
2. **同位置匹配**：旧列表同索引位置的节点可复用（`reuse` 判断）
3. **池中查找**：从剩余旧节点中查找可复用节点
4. **实体化**：无法复用时，调用 `real` 创建新 DOM 节点

**阶段 2：清理**

移除所有未被复用的旧节点。

**阶段 3：位置调整**

倒序遍历结果列表，将节点移动到正确位置。倒序可最小化 DOM 操作次数。

### `reuse`: 节点复用判断

判断一个旧 DOM 节点能否复用为新 `VNode`：

- `null`（注释占位符）↔ 注释节点：直接复用
- `string`（文本）↔ 文本节点：更新 `textContent` 后复用
- 其他情况：不可复用

### `real`: VNode 实体化

将 `VNode` 转为真实 DOM 节点：

- `null` → `document.createComment('')`
- `string` → `document.createTextNode(string)`
- `Node` → 返回自身

## 关键设计决策

### 延迟实体化

`resolve` 不创建任何 DOM 节点，仅产出轻量描述（字符串和 `null`）。实际 DOM 节点只在以下两个时机创建：

- `insert` 中首次渲染
- `patch` 中无法复用时

这避免了大量"创建后立即丢弃"的浪费——`patch` 通常能复用已有文本节点，只需更新 `textContent`。

### 索引式 Pending

`pending` 存储 `[Signal, startIndex, count]` 而非 `[Signal, Node[]]`。当 `patch` 复用旧节点替代新节点时，结果数组中对应位置已经是正确节点。调用方只需 `nodes.slice(start, start + count)` 即可取出准确节点，无需遍历修正引用。

这在嵌套 Signal 场景下尤其重要——避免了同一节点在多层 Signal 中被重复替换。

### Hold 不变量

Signal 追踪的节点列表不能为空，因为 `patch` 依赖旧节点来确定父元素和插入位置。`resolve` 通过 `hold` 参数在内部统一保证这一约束，调用方无需关心。
