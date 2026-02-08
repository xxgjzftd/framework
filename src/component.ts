import { createEffect, isSignal, type Signal } from './reactive'

export type Component<P extends object> = RenderFactory<P[]>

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

export function normalizeRenderable(renderable: Renderable): Node[] {
  if (renderable == null || typeof renderable === 'boolean') {
    return [document.createComment('')]
  }

  if (typeof renderable === 'string' || typeof renderable === 'number') {
    return [document.createTextNode(String(renderable))]
  }

  if (renderable instanceof Node) {
    return [renderable]
  }

  if (Array.isArray(renderable)) {
    const result = renderable.flatMap(normalizeRenderable)
    if (!result.length) {
      result.push(document.createComment(''))
    }
    return result
  }

  if (isSignal(renderable)) {
    let current: Node[] = []
    createEffect(() => {
      const next = normalizeRenderable(renderable())
      current = patch(current, next)
    })
    return current
  }

  console.warn('Invalid renderable: ', renderable)
  return [document.createComment('')]
}

export function render(renderable: Renderable, container: ParentNode) {
  const nodes = normalizeRenderable(renderable)
  const current = Array.from(container.childNodes)
  if (!current.length) {
    container.append(...nodes)
  } else {
    patch(current, nodes)
  }
}

function patch(current: Node[], next: Node[]): Node[] {
  if (!current.length) return next

  const parent = current[0].parentNode
  if (!parent) return next

  const anchor = current[current.length - 1].nextSibling
  const pool = new Set(current) // 可复用节点池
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

    // 从剩余节点中查找可复用的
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

  // 阶段2：移除未使用的节点
  for (const node of pool) {
    parent.removeChild(node)
  }

  // 阶段3：调整位置，倒序遍历以最小化移动
  let after: Node | null = anchor
  for (let i = result.length - 1; i >= 0; i--) {
    const node = result[i]
    if (node.parentNode !== parent || node.nextSibling !== after) {
      parent.insertBefore(node, after)
    }
    after = node
  }

  return result
}

function reuse(old: Node, node: Node): boolean {
  // 注释节点：都是占位符，直接复用
  if (
    old.nodeType === Node.COMMENT_NODE &&
    node.nodeType === Node.COMMENT_NODE
  ) {
    return true
  }

  // 文本节点：更新内容后复用
  if (old.nodeType === Node.TEXT_NODE && node.nodeType === Node.TEXT_NODE) {
    if (old.textContent !== node.textContent) {
      old.textContent = node.textContent
    }
    return true
  }

  return false
}
