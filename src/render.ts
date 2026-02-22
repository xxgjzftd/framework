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

interface ListTree {
  kind: 'list'
  items: RenderTree[]
}

interface EmptyTree {
  kind: 'empty'
}

interface NodeTree {
  kind: 'node'
  node: Node
}

interface SignalTree {
  kind: 'signal'
  signal: Signal<Renderable>
}

interface TextTree {
  kind: 'text'
  text: string
}

type RenderTree = ListTree | EmptyTree | NodeTree | SignalTree | TextTree

interface NodeSegment {
  kind: 'nodes'
  nodes: Node[]
}

interface SignalSegment {
  kind: 'signal'
  range: RenderRange
  signal: Signal<Renderable>
}

type Segment = NodeSegment | SignalSegment

interface RenderRange {
  tree: RenderTree
  parent: ParentNode
  tail: Node | null
  nodes: Node[]
  segments: Segment[]
  children: RenderRange[]
  disposers: VoidFunction[]
  owner: RenderRange | null
}

interface RenderPlan {
  nodes: Node[]
  segments: Segment[]
  children: RenderRange[]
}

const emptyTree: EmptyTree = { kind: 'empty' }
const boundaryMessage = 'render boundary corrupted by external DOM mutation'

/**
 * 设置或移除 HTML 属性，支持 signal 值。
 * `false/null/undefined` 表示移除，`true` 表示设置为空字符串。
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
 * `condition` 为 signal 时返回 computed renderable。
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
 * 将 renderable 挂载到 `parent` 的 `anchor` 之前。
 * 对 signal 会建立响应式更新。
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
    const tree = scanTree(renderable, false)
    const root = createRange(parent, anchor, tree)
    onDispose(() => {
      dropRange(root)
    })
  })

  return () => {
    dispose(scope)
  }
}

/**
 * 注册事件监听，并在当前作用域销毁时自动清理。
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
 * - StoreNode 列表：按索引稳定复用 entry。
 * - 普通信号列表：按 key 缓存复用，支持增删和重排。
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
  keyFn: (item: T, index: number) => PropertyKey = (_, index) => index,
): Renderable {
  if (!isSignal(list)) {
    return list.map((item, index) =>
      (renderFn as (item: T, index: number) => Node)(item, index),
    )
  }

  type Entry = { dispose: VoidFunction; node: Node }

  // StoreNode 路径：按索引稳定复用 entry，依赖 store 细粒度更新。
  if (isStoreNode(list)) {
    const storeList = list as unknown as StoreNode<T[]>
    const entries: Entry[] = []

    onDispose(() => {
      for (const { dispose } of entries) dispose()
      entries.length = 0
    })

    return createComputed<Renderable>(() => {
      const items = storeList()
      const nextLength = items.length
      const previousLength = entries.length

      for (let i = nextLength; i < previousLength; i++) {
        entries[i].dispose()
      }
      entries.length = Math.min(previousLength, nextLength)

      for (let i = previousLength; i < nextLength; i++) {
        const index = i
        const entry = createScope(true)
        const result = runWithScope(entry, () => {
          const itemStore = (
            storeList as unknown as Record<number, StoreNode<T>>
          )[index]
          const node = (
            renderFn as (item: StoreNode<T>, index: number) => Node
          )(itemStore, index)
          return {
            dispose: () => {
              dispose(entry)
            },
            node,
          }
        })
        entries.push(result)
      }

      return entries.map((entry) => entry.node)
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

function isDev(): boolean {
  return (globalThis as { __DEV__?: boolean }).__DEV__ === true
}

/**
 * 将旧节点列表 patch 为新节点列表。
 */
function patch(
  old: Node[],
  nextNodes: Node[],
  parent: ParentNode,
  tail: Node | null,
): Node[] {
  const rest = new Set(old)
  const nodes: Node[] = []

  for (let i = 0; i < nextNodes.length; i++) {
    const nextNode = nextNodes[i]

    if (rest.has(nextNode)) {
      nodes.push(nextNode)
      rest.delete(nextNode)
      continue
    }

    if (i < old.length && rest.has(old[i]) && reuse(old[i], nextNode)) {
      nodes.push(old[i])
      rest.delete(old[i])
      continue
    }

    let hit = false
    for (const node of rest) {
      if (reuse(node, nextNode)) {
        nodes.push(node)
        rest.delete(node)
        hit = true
        break
      }
    }

    if (!hit) {
      nodes.push(nextNode)
    }
  }

  for (const node of rest) {
    if (node.parentNode === parent) {
      parent.removeChild(node)
    }
  }

  let cursor: Node | null = tail
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]
    if (node.parentNode !== parent || node.nextSibling !== cursor) {
      parent.insertBefore(node, cursor)
    }
    cursor = node
  }

  return nodes
}

function reconcile(range: RenderRange, tree: RenderTree): void {
  const old = flattenRange(range)

  if (old.length > 0) {
    if (old[0].parentNode === null) {
      if (isDev()) checkBoundary(old)
      return
    }
    if (isDev()) checkBoundary(old)
  }

  stopSignals(range)

  const tail = old.length > 0 ? old[old.length - 1].nextSibling : range.tail
  const plan = buildPlan(range.parent, tail, tree, range)
  const nextNodes = patch(old, plan.nodes, range.parent, tail)

  range.tree = tree
  range.children = plan.children
  range.nodes = nextNodes
  range.segments = plan.segments
  bind(range)

  updateTails(range)
  startSignals(range)

  let owner = range.owner
  while (owner) {
    updateTails(owner)
    owner = owner.owner
  }
}

function removeNodes(parent: ParentNode, nodes: Node[]): void {
  for (const node of nodes) {
    if (node.parentNode === parent) {
      parent.removeChild(node)
    }
  }
}

/**
 * 判断旧节点是否可复用为新节点。
 */
function reuse(old: Node, nextNode: Node): boolean {
  if (nextNode.nodeType === Node.TEXT_NODE && old.nodeType === Node.TEXT_NODE) {
    if (old.textContent !== nextNode.textContent) {
      old.textContent = nextNode.textContent
    }
    return true
  }

  if (
    nextNode.nodeType === Node.COMMENT_NODE &&
    old.nodeType === Node.COMMENT_NODE
  ) {
    if (old.textContent !== nextNode.textContent) {
      old.textContent = nextNode.textContent
    }
    return true
  }

  return false
}

/**
 * 将 renderable 扫描为内部 RenderTree。
 */
function scanTree(value: Renderable, hold: boolean): RenderTree {
  if (value == null || typeof value === 'boolean') {
    return hold ? { kind: 'node', node: document.createComment('') } : emptyTree
  }

  if (typeof value === 'number' || typeof value === 'string') {
    return { kind: 'text', text: String(value) }
  }

  if (value instanceof Node) {
    return { kind: 'node', node: value }
  }

  if (Array.isArray(value)) {
    const items: RenderTree[] = []
    for (const item of value) {
      const tree = scanTree(item, false)
      if (tree.kind === 'empty') continue
      if (tree.kind === 'list') {
        items.push(...tree.items)
      } else {
        items.push(tree)
      }
    }

    if (items.length === 0) {
      return hold ? { kind: 'node', node: document.createComment('') } : emptyTree
    }

    return { kind: 'list', items }
  }

  if (isSignal(value)) {
    return { kind: 'signal', signal: value }
  }

  console.warn('invalid renderable: ', value)
  return hold ? { kind: 'node', node: document.createComment('') } : emptyTree
}

function startSignals(range: RenderRange): void {
  for (const segment of range.segments) {
    if (segment.kind !== 'signal') continue

    const child = segment.range
    startSignals(child)

    let initialized = true
    const observer = createObserver(() => {
      if (initialized) {
        track(segment.signal)
        initialized = false
        return
      }

      const old = flattenRange(child)
      if (old.length === 0 || old[0].parentNode === null) {
        if (isDev()) checkBoundary(old)
        return
      }
      if (isDev()) checkBoundary(old)

      const tree = scanTree(segment.signal(), true)
      reconcile(child, tree)
    })

    range.disposers.push(() => {
      dispose(observer)
    })
  }
}

function stopSignals(range: RenderRange): void {
  for (const child of range.children) {
    stopSignals(child)
  }
  for (const disposer of range.disposers) {
    disposer()
  }
  range.children = []
  range.segments = []
  range.disposers = []
}

function createRange(
  parent: ParentNode,
  tail: Node | null,
  tree: RenderTree,
): RenderRange {
  const range: RenderRange = {
    tree,
    parent,
    tail,
    nodes: [],
    segments: [],
    children: [],
    disposers: [],
    owner: null,
  }
  reconcile(range, tree)
  return range
}

function dropRange(range: RenderRange): void {
  const nodes = flattenRange(range)
  stopSignals(range)
  removeNodes(range.parent, nodes)
  range.tree = emptyTree
  range.nodes = []
}

function flattenRange(range: RenderRange): Node[] {
  if (range.segments.length === 0) return range.nodes

  const nodes: Node[] = []
  for (const segment of range.segments) {
    if (segment.kind === 'nodes') {
      nodes.push(...segment.nodes)
    } else {
      nodes.push(...flattenRange(segment.range))
    }
  }
  return nodes
}

function firstNode(range: RenderRange): Node | null {
  const nodes = flattenRange(range)
  return nodes.length > 0 ? nodes[0] : null
}

function buildPlan(
  parent: ParentNode,
  tail: Node | null,
  tree: RenderTree,
  owner: RenderRange,
): RenderPlan {
  if (tree.kind === 'empty') {
    return { nodes: [], segments: [], children: [] }
  }

  if (tree.kind === 'text') {
    const node = document.createTextNode(tree.text)
    return {
      nodes: [node],
      segments: [{ kind: 'nodes', nodes: [node] }],
      children: [],
    }
  }

  if (tree.kind === 'node') {
    return {
      nodes: [tree.node],
      segments: [{ kind: 'nodes', nodes: [tree.node] }],
      children: [],
    }
  }

  if (tree.kind === 'signal') {
    const childTree = scanTree(peek(tree.signal), true)
    const child: RenderRange = {
      tree: childTree,
      parent,
      tail,
      nodes: [],
      segments: [],
      children: [],
      disposers: [],
      owner,
    }

    const childPlan = buildPlan(parent, tail, childTree, child)
    child.nodes = childPlan.nodes
    child.segments = childPlan.segments
    child.children = childPlan.children

    return {
      nodes: child.nodes,
      segments: [{ kind: 'signal', range: child, signal: tree.signal }],
      children: [child],
    }
  }

  return buildListPlan(parent, tail, tree.items, owner)
}

function buildListPlan(
  parent: ParentNode,
  tail: Node | null,
  items: RenderTree[],
  owner: RenderRange,
): RenderPlan {
  const list: RenderPlan[] = []
  let cursor = tail

  for (let i = items.length - 1; i >= 0; i--) {
    const plan = buildPlan(parent, cursor, items[i], owner)
    list.push(plan)
    if (plan.nodes.length > 0) {
      cursor = plan.nodes[0]
    }
  }

  const nodes: Node[] = []
  const segments: Segment[] = []
  const children: RenderRange[] = []

  for (let i = list.length - 1; i >= 0; i--) {
    nodes.push(...list[i].nodes)
    segments.push(...list[i].segments)
    children.push(...list[i].children)
  }

  return { nodes, segments, children }
}

function bind(range: RenderRange): void {
  if (range.segments.length === 0) return

  let offset = 0
  for (const segment of range.segments) {
    if (segment.kind === 'nodes') {
      const end = offset + segment.nodes.length
      segment.nodes = range.nodes.slice(offset, end)
      offset = end
      continue
    }

    const length = flattenRange(segment.range).length
    const end = offset + length
    segment.range.nodes = range.nodes.slice(offset, end)
    bind(segment.range)
    offset = end
  }
}

function updateTails(range: RenderRange): void {
  let cursor = range.tail

  for (let i = range.segments.length - 1; i >= 0; i--) {
    const segment = range.segments[i]
    if (segment.kind === 'nodes') {
      if (segment.nodes.length > 0) {
        cursor = segment.nodes[0]
      }
      continue
    }

    segment.range.tail = cursor
    const node = firstNode(segment.range)
    if (node) {
      cursor = node
    }
  }
}

function checkBoundary(nodes: Node[]): void {
  if (nodes.length === 0) return

  const parent = nodes[0].parentNode
  if (!parent) throw new Error(boundaryMessage)

  let cursor = nodes[0]
  for (let i = 1; i < nodes.length; i++) {
    const node = nodes[i]
    if (node.parentNode !== parent) throw new Error(boundaryMessage)
    if (cursor.nextSibling !== node) throw new Error(boundaryMessage)
    cursor = node
  }
}

