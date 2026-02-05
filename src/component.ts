import { createEffect, isSignal, onCleanup, type Signal } from './reactive'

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

export function normalizeRenderable(renderable: Renderable): Node[] {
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
    return renderable.flatMap(normalizeRenderable)
  }

  if (isSignal(renderable)) {
    let nodes: Node[] = []
    createEffect(() => {
      onCleanup(() => {
        nodes.forEach((node) => node.parentNode?.removeChild(node))
      })
      nodes = normalizeRenderable(renderable())
    })
    return nodes
  }

  console.warn('Invalid renderable: ', renderable)
  return []
}
