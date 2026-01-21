import { get, set } from './utils'

export const ROOT = Symbol('ROOT')
export const PATH = Symbol('PATH')
export const VALUE = Symbol('VALUE')
export const CHILDREN = Symbol('CHILDREN')
export const PARENT = Symbol('PARENT')
export const OBSERVERS = Symbol('OBSERVERS')
export const STORES = Symbol('STORES')

export type NoInfer<T extends any> = [T][T extends any ? 0 : never]
export type IfNever<T, Y = true, N = false> = [T] extends [never] ? Y : N

type Children<T> = T extends object ? { [K in keyof T]-?: StoreNode<T[K]> } : {}

/**
 * 响应式数据节点
 *
 * 访问代理数据的 `内部` 属性，相当于访问原始数据的同名属性。
 * 访问代理数据的 `非内部` 属性（也就是 `node[VALUE]` 的属性）时，会返回对应的 `StoreNode`。
 */
type StoreNode<V> = {
  /**
   * 当前节点的根节点。
   *
   * 和 `[PATH]` 属性配合使用，用于读写当前节点的值。
   * 所有子节点引用同一个 `[ROOT]` ，同时 `[ROOT]` 属性不可变，
   * `writeStore(store, newValue)` 做的是 `store[ROOT].value = newValue`。
   * 这样可以确保所有子节点永远引用同一个源数据。
   */
  readonly [ROOT]: { value: unknown }

  /**
   * 当前节点在根节点上的路径。
   *
   * 和 `[ROOT]` 属性配合使用，用于读写当前节点的值。
   * 根节点的 `[PATH]` 属性为空数组。
   */
  readonly [PATH]: readonly PropertyKey[]

  /**
   * 当前节点的值。
   *
   * 根据 `[PATH]` 属性，从 `[ROOT]` 属性中动态获取。
   */
  readonly [VALUE]: V

  /**
   * 当前节点的父节点。
   */
  readonly [PARENT]?: StoreNode<unknown>

  /**
   * 当前节点的子节点。
   *
   * 缓存已经创建的子节点。
   */
  [CHILDREN]?: Children<V>

  /**
   * 当前节点的观察者。
   */
  [OBSERVERS]?: Set<Observer<any>>
} & Children<V>

const PASSTHROUGH_KEYS = new Set<PropertyKey>([
  ROOT,
  PATH,
  PARENT,
  CHILDREN,
  OBSERVERS,
])

const handler: ProxyHandler<Record<PropertyKey, unknown>> = {
  get(target, key, receiver) {
    if (PASSTHROUGH_KEYS.has(key)) return target[key]

    const root = target[ROOT] as { value: unknown }
    const path = target[PATH] as PropertyKey[]
    if (key === VALUE) return get(root.value, path)

    target[CHILDREN] = target[CHILDREN] || {}
    const children = target[CHILDREN] as Record<PropertyKey, unknown>
    return (
      children[key] ||
      (children[key] = createStoreInternal(root, [...path, key], receiver))
    )
  },
}

function createStoreInternal(
  root: { value: unknown },
  path: PropertyKey[],
  parent?: StoreNode<unknown>,
): StoreNode<unknown> {
  const node = { [ROOT]: root, [PATH]: path, [PARENT]: parent }
  return new Proxy(node, handler) as StoreNode<unknown>
}

export function createStore<R>(source: R): StoreNode<R> {
  return createStoreInternal({ value: source }, []) as StoreNode<R>
}

export function readStore<V>(node: StoreNode<V>): V {
  track(node)
  return node[VALUE]
}

export function writeStore<V>(
  node: StoreNode<V>,
  value: V | ((value: V) => V),
): void {
  if (typeof value === 'function') {
    value = (value as (value: V) => V)(node[VALUE])
  }

  const root = node[ROOT]
  const path = node[PATH]
  if (!path.length) {
    root.value = value
  } else {
    set(root.value, path, value)
  }

  trigger(node)
}

interface Observer<V> {
  value: V
  [STORES]?: Set<StoreNode<any>>
  update: ObserverUpdateFunction<V>
}

type ObserverUpdateFunction<P, N extends P = P> = (prev: P) => N

export let ActiveObserver: Observer<any> | null = null

export function createObserver<V>(
  update: ObserverUpdateFunction<NoInfer<V> | undefined, V>,
): Observer<V>
export function createObserver<V>(
  update: ObserverUpdateFunction<NoInfer<V>, V>,
  init: V,
): Observer<V>
export function createObserver<V>(
  update: ObserverUpdateFunction<NoInfer<V> | undefined, V>,
  init?: V,
): Observer<V> {
  const observer = { update, value: init } as Observer<V>
  runObserver(observer)
  return observer
}

export function track(node: StoreNode<any>): void {
  if (ActiveObserver) {
    const observers = node[OBSERVERS] ?? (node[OBSERVERS] = new Set())
    observers.add(ActiveObserver)

    const stores =
      ActiveObserver[STORES] ?? (ActiveObserver[STORES] = new Set())
    stores.add(node)

    if (node[PARENT]) {
      track(node[PARENT])
    }
  }
}

export function trigger(node: StoreNode<any>): void {
  if (node[OBSERVERS]) {
    const observers = Array.from(node[OBSERVERS])
    for (const observer of observers) {
      runObserver(observer)
    }
  }
}

export function cleanObserver(observer: Observer<any>): void {
  if (observer[STORES]) {
    for (const store of observer[STORES]!) {
      store[OBSERVERS]?.delete(observer)
    }
    observer[STORES] = undefined
  }
}

export function runObserver(observer: Observer<any>): void {
  cleanObserver(observer)
  const prevActiveObserver = ActiveObserver
  ActiveObserver = observer
  observer.value = observer.update(observer.value)
  ActiveObserver = prevActiveObserver
}
