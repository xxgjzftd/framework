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

export function insert(renderable: Renderable, container: ParentNode) {
  mount(renderable, container, null)
}

export function mount(
  renderable: Renderable,
  parent: ParentNode,
  anchor: Node | null,
): Node[] {
  const nodes = resolve(renderable, parent, anchor)
  for (const node of nodes) {
    if (node.parentNode !== parent) {
      parent.insertBefore(node, anchor)
    }
  }
  return nodes
}

function patch(
  current: Node[],
  next: Node[],
  parent: ParentNode,
  anchor: Node | null,
): Node[] {
  if (current.length === 0) {
    for (const node of next) {
      if (node.parentNode !== parent) {
        parent.insertBefore(node, anchor)
      }
    }
    return next
  }

  const endAnchor = current[current.length - 1].nextSibling
  const pool = new Set(current)
  const result: Node[] = []

  // Phase 1: Build result with maximum reuse
  for (let i = 0; i < next.length; i++) {
    const node = next[i]

    if (pool.has(node)) {
      result.push(node)
      pool.delete(node)
      continue
    }

    if (i < current.length && pool.has(current[i]) && reuse(current[i], node)) {
      result.push(current[i])
      pool.delete(current[i])
      continue
    }

    let found = false
    for (const old of pool) {
      if (reuse(old, node)) {
        result.push(old)
        pool.delete(old)
        found = true
        break
      }
    }

    if (!found) {
      result.push(node)
    }
  }

  // Phase 2: Remove unused nodes
  for (const node of pool) {
    parent.removeChild(node)
  }

  // Phase 3: Position nodes (reverse order)
  let after: Node | null = endAnchor
  for (let i = result.length - 1; i >= 0; i--) {
    const node = result[i]
    if (node.parentNode !== parent || node.nextSibling !== after) {
      parent.insertBefore(node, after)
    }
    after = node
  }

  return result
}

function resolve(
  renderable: Renderable,
  parent: ParentNode,
  anchor: Node | null,
): Node[] {
  if (renderable == null || typeof renderable === 'boolean') {
    return []
  }

  if (typeof renderable === 'string' || typeof renderable === 'number') {
    return [document.createTextNode(String(renderable))]
  }

  if (renderable instanceof Node) {
    return [renderable]
  }

  if (Array.isArray(renderable)) {
    return renderable.flatMap((item) => resolve(item, parent, anchor))
  }

  if (isSignal(renderable)) {
    let current: Node[] = []
    createEffect(() => {
      const effectAnchor = current[0] ?? anchor
      const next = resolve(renderable(), parent, effectAnchor)

      if (next.length === 0) {
        next.push(document.createComment(''))
      }

      current = patch(current, next, parent, effectAnchor)
    })
    return current
  }

  console.warn('Invalid renderable: ', renderable)
  return []
}

function reuse(old: Node, node: Node): boolean {
  if (
    old.nodeType === Node.COMMENT_NODE &&
    node.nodeType === Node.COMMENT_NODE
  ) {
    return true
  }

  if (old.nodeType === Node.TEXT_NODE && node.nodeType === Node.TEXT_NODE) {
    if (old.textContent !== node.textContent) {
      old.textContent = node.textContent
    }
    return true
  }

  return false
}
