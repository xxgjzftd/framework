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
  track,
  type Signal,
  type StoreNode,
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

interface ResolveResult {
  nodes: VNode[]
  /**
   * 待建立 effect 的 signal 边界项及其在 nodes 中的位置范围。
   */
  pending: PendingEntry[]
}

/** 虚拟节点：null 延迟创建注释占位符，string 延迟创建文本节点 */
type VNode = Node | null | string

interface PendingEntry {
  count: number
  init: ResolveResult
  signal: Signal<Renderable>
  start: number
}

/**
 * 响应式设置元素 HTML 属性。
 * false/null/undefined 移除属性，true 设置空字符串。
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
 * 条件渲染。根据条件返回对应分支 Renderable。
 * 若 condition 为信号，自动创建计算属性追踪变化。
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
 * 将 Renderable 插入到指定父节点和锚点位置
 * 对于信号，创建初始节点并设置响应式更新
 */
export function insert(
  renderable: Renderable,
  parent: ParentNode,
  anchor: Node | null = null,
): VoidFunction {
  const scope = createScope(true)
  runWithScope(scope, () => {
    const r = resolve(renderable)
    const nodes: Node[] = []
    for (const v of r.nodes) {
      const node = real(v)
      nodes.push(node)
      parent.insertBefore(node, anchor)
    }

    for (const pending of r.pending) {
      active(pending, nodes.slice(pending.start, pending.start + pending.count))
    }
  })

  return () => {
    dispose(scope)
  }
}

/**
 * 注册事件监听器，并在所属响应式作用域销毁时自动移除。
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
 * 响应式设置元素 DOM 属性。
 * 类似 insert 统一处理静态值和信号。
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
 * 列表渲染。将数组映射为 DOM 节点，支持响应式更新。
 *
 * StoreNode 版本：基于索引缓存，利用 Store 细粒度响应式自动更新属性变化。
 * 普通 Signal 版本：基于 key 缓存，支持高效增删和重排。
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

  // StoreNode：基于索引缓存，依赖 Store 路径自动响应属性变化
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

  // 普通 Signal：基于 key 缓存，支持增删和重排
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

function active(entry: PendingEntry, nodes: Node[]) {
  let initial = true
  createObserver(() => {
    let r: ResolveResult
    if (initial) {
      track(entry.signal)
      r = entry.init
      initial = false
    } else {
      if (nodes.length === 0 || nodes[0].parentNode === null) {
        return
      }
      r = resolve(entry.signal(), true)
      nodes = patch(nodes, r.nodes)
    }

    for (const pending of r.pending) {
      active(pending, nodes.slice(pending.start, pending.start + pending.count))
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
 * 将旧节点列表 patch 为新虚拟节点列表
 */
function patch(old: Node[], nu: VNode[]): Node[] {
  if (old.length === 0) throw new Error('old is empty')
  const parent = old[0].parentNode
  if (!parent) throw new Error('parent is null')

  const rest = new Set(old)
  const nodes: Node[] = []

  // 阶段1：构建结果列表，最大化复用
  for (let i = 0; i < nu.length; i++) {
    const n = nu[i]

    // 真实节点且存在于旧列表中，直接复用
    if (n instanceof Node && rest.has(n)) {
      nodes.push(n)
      rest.delete(n)
      continue
    }

    // 优先同位置匹配
    if (i < old.length && rest.has(old[i]) && reuse(old[i], n)) {
      nodes.push(old[i])
      rest.delete(old[i])
      continue
    }

    // 从剩余池中查找可复用节点
    let hit = false
    for (const r of rest) {
      if (reuse(r, n)) {
        nodes.push(r)
        rest.delete(r)
        hit = true
        break
      }
    }

    // 无法复用，实体化新节点
    if (!hit) {
      nodes.push(real(n))
    }
  }

  // 阶段2：移除未使用节点
  for (const node of rest) {
    parent.removeChild(node)
  }

  // 阶段3：调整位置，倒序遍历以最小化移动
  let tail: Node | null = old[old.length - 1].nextSibling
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
 * 解析 Renderable 为 VNode[] 并收集待处理信号
 * 纯函数，不创建 DOM 节点，仅产出轻量描述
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
        pending.push({
          ...p,
          start: p.start + offset,
        })
      }
    }

    if (hold && nodes.length === 0) nodes.push(null)
    return { nodes, pending }
  }

  if (isSignal(renderable)) {
    // 使用 peek 获取当前值而不创建依赖
    const r = resolve(peek(renderable), true)
    return {
      nodes: r.nodes,
      pending: [
        {
          count: r.nodes.length,
          init: r,
          signal: renderable,
          start: 0,
        },
      ],
    }
  }

  console.warn('invalid renderable: ', renderable)
  return { nodes: hold ? [null] : [], pending: [] }
}

/** 判断旧节点能否复用为新虚拟节点 */
function reuse(old: Node, nu: VNode): boolean {
  // 注释占位符复用
  if (nu === null && old.nodeType === Node.COMMENT_NODE) return true

  // 文本节点复用并更新内容
  if (typeof nu === 'string' && old.nodeType === Node.TEXT_NODE) {
    if (old.textContent !== nu) old.textContent = nu
    return true
  }

  return false
}
