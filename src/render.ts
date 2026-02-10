import { createEffect, isSignal, type Signal, untrack } from './reactive'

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
   * 待建立 effect 的 signal 及其在 nodes 中的位置范围
   * [signal, startIndex, count]，count 一定大于 0
   */
  pending: [Signal<Renderable>, number, number][]
}

/** 虚拟节点：null 延迟创建注释占位符，string 延迟创建文本节点 */
type VNode = Node | null | string

/**
 * 将 Renderable 插入到指定父节点和锚点位置
 * 对于信号，创建初始节点并设置响应式更新
 */
export function insert(
  renderable: Renderable,
  parent: ParentNode,
  anchor: Node | null = null,
) {
  const r = resolve(renderable)
  const nodes: Node[] = []
  for (const v of r.nodes) {
    const node = real(v)
    nodes.push(node)
    parent.insertBefore(node, anchor)
  }

  for (const [signal, start, count] of r.pending) {
    active(signal, nodes.slice(start, start + count))
  }
}

function active(signal: Signal<Renderable>, nodes: Node[]) {
  let initial = true
  createEffect(() => {
    const value = signal()
    if (initial) {
      initial = false
    } else {
      const r = resolve(value, true)
      nodes = patch(nodes, r.nodes)

      for (const [signal, start, count] of r.pending) {
        active(signal, nodes.slice(start, start + count))
      }
    }
  })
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
    const pending: [Signal<Renderable>, number, number][] = []

    for (const item of renderable) {
      const r = resolve(item)
      const offset = nodes.length
      nodes.push(...r.nodes)
      for (const [s, start, count] of r.pending) {
        pending.push([s, start + offset, count])
      }
    }

    if (hold && nodes.length === 0) nodes.push(null)
    return { nodes, pending }
  }

  if (isSignal(renderable)) {
    // 使用 untrack 获取当前值而不创建依赖
    const r = resolve(
      untrack(() => renderable()),
      true,
    )
    return {
      nodes: r.nodes,
      pending: [...r.pending, [renderable, 0, r.nodes.length]],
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
