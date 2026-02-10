import { createEffect, isSignal, type Signal, untrack } from './reactive'

export type Renderable =
  | boolean
  | Node
  | null
  | number
  | Renderable[]
  | Signal<Renderable>
  | string
  | undefined

interface PatchResult {
  /** 新的节点列表 */
  nodes: Node[]
  /** 节点替换映射：旧节点 -> 新节点 */
  subs: Map<Node, Node>
}

interface ResolveResult {
  nodes: Node[]
  /**
   * 待建立 effect 的 signal 和对应节点元组列表
   * Node[] 一定不为空，由 resolve 函数保证
   */
  pending: [Signal<Renderable>, Node[]][]
}

/**
 * 将 Renderable 插入到指定父节点和锚点位置
 * 对于信号，创建初始节点并设置响应式更新
 */
export function insert(
  renderable: Renderable,
  parent: ParentNode,
  anchor: Node | null = null,
) {
  const result = resolve(renderable)
  for (const node of result.nodes) {
    parent.insertBefore(node, anchor)
  }

  for (const [signal, nodes] of result.pending) {
    active(signal, nodes)
  }
}

function active(signal: Signal<Renderable>, nodes: Node[]) {
  let initial = true
  createEffect(() => {
    const value = signal()
    if (initial) {
      initial = false
    } else {
      const rr = resolve(value)
      const pr = patch(nodes, rr.nodes)
      nodes = pr.nodes

      // 修正 pending 中的节点引用
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      for (const [_, nodes] of rr.pending) {
        for (let i = 0; i < nodes.length; i++) {
          nodes[i] = pr.subs.get(nodes[i]) ?? nodes[i]
        }
      }

      for (const [signal, nodes] of rr.pending) {
        active(signal, nodes)
      }
    }
  })
}

/**
 * 将旧节点列表 patch 为新节点列表
 */
function patch(old: Node[], nu: Node[]): PatchResult {
  if (old.length === 0) throw new Error('old is empty')
  const parent = old[0].parentNode
  if (!parent) throw new Error('parent is null')

  const rest = new Set(old)
  const nodes: Node[] = []
  const subs = new Map<Node, Node>()

  // 阶段1：构建结果列表，最大化复用
  for (let i = 0; i < nu.length; i++) {
    const n = nu[i]

    // 相同引用，直接复用
    if (rest.has(n)) {
      nodes.push(n)
      rest.delete(n)
      continue
    }

    // 优先同位置匹配
    if (i < old.length && rest.has(old[i]) && reuse(old[i], n)) {
      nodes.push(old[i])
      subs.set(n, old[i])
      rest.delete(old[i])
      continue
    }

    // 从剩余池中查找可复用节点
    let hit = false
    for (const r of rest) {
      if (reuse(r, n)) {
        nodes.push(r)
        subs.set(n, r)
        rest.delete(r)
        hit = true
        break
      }
    }

    // 使用新节点
    if (!hit) {
      nodes.push(n)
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

  return { nodes, subs }
}

/**
 * 解析 Renderable 为 Node[] 并收集待处理信号
 * 纯函数，对于信号，使用 untrack 获取当前值并递归解析
 */
function resolve(renderable: Renderable): ResolveResult {
  if (renderable == null || typeof renderable === 'boolean') {
    return { nodes: [], pending: [] }
  }

  if (typeof renderable === 'string' || typeof renderable === 'number') {
    return { nodes: [document.createTextNode(String(renderable))], pending: [] }
  }

  if (renderable instanceof Node) {
    return { nodes: [renderable], pending: [] }
  }

  if (Array.isArray(renderable)) {
    const results = renderable.map(resolve)
    const nodes: Node[] = []
    const pending: [Signal<Renderable>, Node[]][] = []

    for (const result of results) {
      nodes.push(...result.nodes)
      pending.push(...result.pending)
    }

    return { nodes, pending }
  }

  if (isSignal(renderable)) {
    // 使用 untrack 获取当前值而不创建依赖
    const result = resolve(untrack(() => renderable()))
    /**
     * signal 在 active 时，需要建立 effect
     * 在 effect 中，会去 patch
     * patch 需要旧节点不能为空
     * 因为，需要旧节点来确定插入位置和父节点
     */
    if (result.nodes.length === 0) {
      const nodes = [document.createComment('')]
      return { nodes, pending: [[renderable, nodes]] }
    } else {
      return {
        nodes: result.nodes,
        pending: [...result.pending, [renderable, result.nodes]],
      }
    }
  }

  console.warn('invalid renderable: ', renderable)
  return { nodes: [], pending: [] }
}

function reuse(a: Node, b: Node): boolean {
  // 注释节点：都是占位符，直接复用
  if (a.nodeType === Node.COMMENT_NODE && b.nodeType === Node.COMMENT_NODE) {
    return true
  }

  // 文本节点：更新内容并复用
  if (a.nodeType === Node.TEXT_NODE && b.nodeType === Node.TEXT_NODE) {
    if (a.textContent !== b.textContent) {
      a.textContent = b.textContent
    }
    return true
  }

  return false
}
