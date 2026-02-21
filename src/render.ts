import {
  createComputed,
  createObserver,
  createScope,
  dispose,
  isSignal,
  isStoreNode,
  onDispose,
  peek,
  runWithScope,
  type Signal,
  type StoreNode,
  track,
} from './reactive'

export type Component<P extends object> = RenderFactory<P[]>

export type MaybeSignal<T> = Signal<T> | T

export type ParentProps<P extends object> = P & { children?: Renderable }

export type Renderable =
  | boolean
  | Node
  | null
  | number
  | Renderable[]
  | Signal<Renderable>
  | string
  | undefined

export type RenderFactory<Args extends unknown[] = unknown[]> = (
  ...args: Args
) => Renderable

export type WithSignal<T> = {
  [K in keyof T]: T[K] extends Renderable ? Signal<T[K]> | T[K] : T[K]
}

interface PendingEntry {
  count: number
  pending: PendingEntry[]
  signal: Signal<Renderable>
  start: number
}

interface ResolveResult {
  nodes: VNode[]
  /**
   * 待建立 effect 的 signal 边界信息。
   */
  pending: PendingEntry[]
}

/** 虚拟节点：null 延迟创建注释占位符，string 延迟创建文本节点 */
type VNode = Node | null | string

/**
 * 设置/移除 HTML 属性，支持 signal 值。
 * false/null/undefined 表示移除，true 表示设置为空字符串。
 */
export function attr(
  el: Element,
  name: string,
  value: MaybeSignal<boolean | null | string | undefined>,
): void {
  if (isSignal(value)) {
    createObserver(() => {
      applyAttr(el, name, value())
    })
  } else {
    applyAttr(el, name, value)
  }
}

/**
 * 条件渲染辅助函数。
 * condition 为 signal 时返回 computed renderable。
 */
export function cond(
  condition: MaybeSignal<boolean>,
  whenTrue: Renderable,
  whenFalse?: Renderable,
): Renderable {
  if (!isSignal(condition)) {
    return condition ? whenTrue : (whenFalse ?? null)
  }
  return createComputed<Renderable>(() =>
    condition() ? whenTrue : (whenFalse ?? null),
  )
}

/**
 * 将 renderable 挂载到 parent 的 anchor 前。
 * 对于 signal 会建立响应式更新。
 */
export function mount(
  parent: ParentNode,
  renderable: Renderable,
  anchor: Node | null = null,
): VoidFunction {
  if (anchor !== null && anchor.parentNode !== parent) {
    throw new Error('anchor is not a child of parent')
  }

  const scope = createScope()
  runWithScope(scope, () => {
    const r = resolve(renderable)
    const nodes: Node[] = []
    const mounted = new Set<Node>()
    for (const v of r.nodes) {
      const node = real(v)
      nodes.push(node)
      mounted.add(node)
      parent.insertBefore(node, anchor)
    }

    const onNodesChange = (prev: Node[], next: Node[]) => {
      const nextSet = new Set(next)
      for (const node of prev) {
        if (!nextSet.has(node)) mounted.delete(node)
      }
      for (const node of next) mounted.add(node)
    }

    for (const pe of r.pending) {
      active(pe, nodes.slice(pe.start, pe.start + pe.count), onNodesChange)
    }

    onDispose(() => {
      for (const node of mounted) {
        if (node.parentNode === parent) {
          parent.removeChild(node)
        }
      }
      mounted.clear()
    })
  })

  return () => {
    dispose(scope)
  }
}

/**
 * 注册事件监听，并在作用域销毁时自动清理。
 */
export function on<K extends keyof HTMLElementEventMap>(
  el: HTMLElement,
  event: K,
  handler: (ev: HTMLElementEventMap[K]) => void,
): void {
  el.addEventListener(event, handler)
  onDispose(() => {
    el.removeEventListener(event, handler)
  })
}

/**
 * 设置 DOM 属性，支持 signal 值。
 */
export function prop<E extends Element, K extends keyof E>(
  el: E,
  key: K,
  value: MaybeSignal<E[K]>,
): void {
  if (isSignal(value)) {
    createObserver(() => {
      el[key] = value()
    })
  } else {
    el[key] = value
  }
}

/**
 * 列表渲染辅助函数，包含两条优化路径：
 * - StoreNode 列表：基于索引稳定复用 entry
 * - 普通信号列表：基于 key 缓存复用
 */
export function repeat<T>(
  list: StoreNode<T[]>,
  renderFn: (item: StoreNode<T>, index: number) => Node,
  keyFn?: (item: T, index: number) => PropertyKey,
): Renderable
export function repeat<T>(
  list: MaybeSignal<T[]>,
  renderFn: (item: T, index: number) => Node,
  keyFn?: (item: T, index: number) => PropertyKey,
): Renderable
export function repeat<T>(
  list: MaybeSignal<T[]>,
  renderFn:
    | ((item: StoreNode<T>, index: number) => Node)
    | ((item: T, index: number) => Node),
  keyFn: (item: T, index: number) => PropertyKey = (_, i) => i,
): Renderable {
  if (!isSignal(list)) {
    return list.map((item, i) =>
      (renderFn as (item: T, index: number) => Node)(item, i),
    )
  }

  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  type Entry = { dispose: VoidFunction; node: Node }

  // StoreNode 路径：按索引缓存，依赖 store 细粒度更新。
  if (isStoreNode(list)) {
    const storeList = list as unknown as StoreNode<T[]>
    const entries: Entry[] = []

    onDispose(() => {
      for (const { dispose } of entries) dispose()
      entries.length = 0
    })

    return createComputed<Renderable>(() => {
      const items = storeList()
      const newLen = items.length
      const oldLen = entries.length

      for (let i = newLen; i < oldLen; i++) {
        entries[i].dispose()
      }
      entries.length = Math.min(oldLen, newLen)

      for (let i = oldLen; i < newLen; i++) {
        const idx = i
        const entry = createScope(true)
        const result = runWithScope(entry, () => {
          const itemStore = (
            storeList as unknown as Record<number, StoreNode<T>>
          )[idx]
          const node = (
            renderFn as (item: StoreNode<T>, index: number) => Node
          )(itemStore, idx)
          return {
            dispose: () => {
              dispose(entry)
            },
            node,
          }
        })
        entries.push(result)
      }

      return entries.map((e) => e.node)
    })
  }

  // 普通信号路径：按 key 缓存，支持增删和重排。
  const cache = new Map<PropertyKey, Entry>()

  onDispose(() => {
    for (const { dispose } of cache.values()) dispose()
    cache.clear()
  })

  return createComputed<Renderable>(() => {
    const items = list()
    const usedKeys = new Set<PropertyKey>()
    const nodes: Node[] = []

    for (let i = 0; i < items.length; i++) {
      const key = keyFn(items[i], i)
      usedKeys.add(key)

      const cached = cache.get(key)
      if (cached) {
        nodes.push(cached.node)
      } else {
        const entry = createScope(true)
        const result = runWithScope(entry, () => {
          const node = (renderFn as (item: T, index: number) => Node)(
            items[i],
            i,
          )
          return {
            dispose: () => {
              dispose(entry)
            },
            node,
          }
        })
        cache.set(key, result)
        nodes.push(result.node)
      }
    }

    for (const [key, { dispose }] of cache) {
      if (!usedKeys.has(key)) {
        dispose()
        cache.delete(key)
      }
    }

    return nodes
  })
}

function active(
  entry: PendingEntry,
  nodes: Node[],
  onNodesChange?: (prev: Node[], next: Node[]) => void,
) {
  let initial = true
  createObserver(() => {
    let pes: PendingEntry[]
    if (initial) {
      track(entry.signal)
      pes = entry.pending
      initial = false
    } else {
      if (nodes.length === 0 || nodes[0].parentNode === null) {
        return
      }
      const prev = nodes
      const result = resolve(entry.signal(), true)
      nodes = patch(nodes, result.nodes)
      onNodesChange?.(prev, nodes)
      pes = result.pending
    }

    for (const pe of pes) {
      active(pe, nodes.slice(pe.start, pe.start + pe.count), onNodesChange)
    }
  })
}

function applyAttr(
  el: Element,
  name: string,
  value: boolean | null | string | undefined,
): void {
  if (value == null || value === false) {
    el.removeAttribute(name)
  } else if (value === true) {
    el.setAttribute(name, '')
  } else {
    el.setAttribute(name, value)
  }
}

/**
 * 将旧节点列表 patch 为新虚拟节点列表。
 */
function patch(old: Node[], nu: VNode[]): Node[] {
  if (old.length === 0) throw new Error('old is empty')
  const parent = old[0].parentNode
  if (!parent) throw new Error('parent is null')
  const boundary = old[old.length - 1].nextSibling

  const rest = new Set(old)
  const nodes: Node[] = []

  // 阶段 1：构建结果列表，尽量复用旧节点。
  for (let i = 0; i < nu.length; i++) {
    const n = nu[i]

    // 新值本身是旧列表中的真实节点，直接复用。
    if (n instanceof Node && rest.has(n)) {
      nodes.push(n)
      rest.delete(n)
      continue
    }

    // 优先尝试同位置复用。
    if (i < old.length && rest.has(old[i]) && reuse(old[i], n)) {
      nodes.push(old[i])
      rest.delete(old[i])
      continue
    }

    // 回退：在剩余节点池中查找可复用节点。
    let hit = false
    for (const r of rest) {
      if (reuse(r, n)) {
        nodes.push(r)
        rest.delete(r)
        hit = true
        break
      }
    }

    // 无法复用时创建新节点。
    if (!hit) {
      nodes.push(real(n))
    }
  }

  // 阶段 2：移除未被复用的旧节点。
  for (const node of rest) {
    parent.removeChild(node)
  }

  // 阶段 3：按目标顺序重排节点。
  let tail: Node | null = boundary
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]
    if (node.parentNode !== parent || node.nextSibling !== tail) {
      parent.insertBefore(node, tail)
    }
    tail = node
  }

  return nodes
}

/** 将 VNode 实体化为真实 DOM 节点 */
function real(v: VNode): Node {
  if (v === null) return document.createComment('')
  if (typeof v === 'string') return document.createTextNode(v)
  return v
}

/**
 * 将 renderable 解析为虚拟节点与待激活 signal 边界。
 * 纯函数，不在这里分配 DOM。
 */
function resolve(renderable: Renderable, hold = false): ResolveResult {
  if (renderable == null || typeof renderable === 'boolean') {
    return { nodes: hold ? [null] : [], pending: [] }
  }

  if (typeof renderable === 'string' || typeof renderable === 'number') {
    return { nodes: [String(renderable)], pending: [] }
  }

  if (renderable instanceof Node) {
    return { nodes: [renderable], pending: [] }
  }

  if (Array.isArray(renderable)) {
    const nodes: VNode[] = []
    const pending: PendingEntry[] = []

    for (const item of renderable) {
      const r = resolve(item)
      const offset = nodes.length
      nodes.push(...r.nodes)
      for (const p of r.pending) {
        pending.push({ ...p, start: p.start + offset })
      }
    }

    if (hold && nodes.length === 0) nodes.push(null)
    return { nodes, pending }
  }

  if (isSignal(renderable)) {
    // 使用 peek 读取当前值，避免在 resolve 期间建立依赖。
    const r = resolve(peek(renderable), true)
    return {
      nodes: r.nodes,
      pending: [
        {
          count: r.nodes.length,
          pending: r.pending,
          signal: renderable,
          start: 0,
        },
      ],
    }
  }

  console.warn('invalid renderable: ', renderable)
  return { nodes: hold ? [null] : [], pending: [] }
}

/** 判断旧节点是否可复用为新虚拟节点。 */
function reuse(old: Node, nu: VNode): boolean {
  if (nu === null && old.nodeType === Node.COMMENT_NODE) return true

  if (typeof nu === 'string' && old.nodeType === Node.TEXT_NODE) {
    if (old.textContent !== nu) old.textContent = nu
    return true
  }

  return false
}
