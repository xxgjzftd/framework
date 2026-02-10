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
      const result = resolve(value)
      nodes = patch(nodes, result.nodes)
      for (const [signal, nodes] of result.pending) {
        active(signal, nodes)
      }
    }
  })
}

/**
 * 将当前节点列表 patch 为下一个节点列表
 */
function patch(current: Node[], next: Node[]): Node[] {
  if (current.length === 0) throw new Error('current is empty')
  const parent = current[0].parentNode
  if (!parent) throw new Error('parent is null')

  const pool = new Set(current)
  const result: Node[] = []

  // 阶段1：构建结果列表，最大化复用
  for (let i = 0; i < next.length; i++) {
    const node = next[i]

    // 相同引用，直接复用
    if (pool.has(node)) {
      result.push(node)
      pool.delete(node)
      continue
    }

    // 优先同位置匹配
    if (i < current.length && pool.has(current[i]) && reuse(current[i], node)) {
      result.push(current[i])
      pool.delete(current[i])
      continue
    }

    // 从剩余池中查找可复用节点
    let found = false
    for (const old of pool) {
      if (reuse(old, node)) {
        result.push(old)
        pool.delete(old)
        found = true
        break
      }
    }

    // 使用新节点
    if (!found) {
      result.push(node)
    }
  }

  // 阶段2：移除未使用节点
  for (const node of pool) {
    parent.removeChild(node)
  }

  // 阶段3：调整位置，倒序遍历以最小化移动
  let after: Node | null = current[current.length - 1].nextSibling
  for (let i = result.length - 1; i >= 0; i--) {
    const node = result[i]
    if (node.parentNode !== parent || node.nextSibling !== after) {
      parent.insertBefore(node, after)
    }
    after = node
  }

  return result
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
     * patch 需要当前节点不能为空
     * 因为，需要当前节点来确定插入位置和父节点
     */
    if (result.nodes.length === 0) {
      const nodes = [document.createComment('')]
      return { nodes, pending: [[renderable, nodes]] }
    } else {
      return { nodes: result.nodes, pending: [[renderable, result.nodes]] }
    }
  }

  console.warn('invalid renderable: ', renderable)
  return { nodes: [], pending: [] }
}

function reuse(old: Node, node: Node): boolean {
  // 注释节点：都是占位符，直接复用
  if (
    old.nodeType === Node.COMMENT_NODE &&
    node.nodeType === Node.COMMENT_NODE
  ) {
    return true
  }

  // 文本节点：更新内容并复用
  if (old.nodeType === Node.TEXT_NODE && node.nodeType === Node.TEXT_NODE) {
    if (old.textContent !== node.textContent) {
      old.textContent = node.textContent
    }
    return true
  }

  return false
}
