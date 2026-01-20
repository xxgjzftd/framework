export const VALUE = Symbol('VALUE')
export const KEY = Symbol('KEY')
export const PARENT = Symbol('PARENT')
export const CHILDREN = Symbol('CHILDREN')
export const OBSERVERS = Symbol('OBSERVERS')
export const STORES = Symbol('STORES')

export type NoInfer<T extends any> = [T][T extends any ? 0 : never]
export type IfNever<T, Y = true, N = false> = [T] extends [never] ? Y : N

type Children<T> = T extends object
  ? { [K in keyof T]-?: StoreNodeProxy<T[K]> }
  : {}

/**
 * `StoreNode` 的原始数据。
 */
type StoreNodeRaw<V> = {
  /**
   * 当前节点的值。
   *
   * 当前节点为非根节点时，这个值实际上缓存了 `node[PARENT][VALUE][node[KEY]]`，避免在读写过程中向上层递归查找。
   * 这种情况下，我们在 `writeStore` 时，会同时写入 `node[PARENT][VALUE][node[KEY]]` 和 `node[VALUE]`。
   */
  [VALUE]: V

  /**
   * 当前节点的观察者。
   */
  [OBSERVERS]?: Set<Observer<any>>

  /**
   * 当前节点在父节点中的键。
   *
   * 用于读写当前节点的值。
   * 当前节点为根节点时，`[KEY]` 不存在。
   */
  [KEY]?: PropertyKey

  /**
   * 当前节点的父节点。
   *
   * 用于读写当前节点的值。
   * 当前节点为根节点时，`[PARENT]` 不存在。
   * 在依赖收集过程中，当通过 `readStore(store)` 读取当前节点的值时，不仅会收集当前节点，还会递归收集当前节点的父节点。
   */
  [PARENT]?: StoreNodeProxy<Record<PropertyKey, unknown>>
} & (V extends object
  ? {
      /**
       * 当前节点的子节点。
       *
       * 缓存已经创建的子节点。
       */
      [CHILDREN]?: Children<V>
    }
  : {})

/**
 * `StoreNode` 的代理数据。
 *
 * 访问代理数据的 `内部` 属性，相当于访问原始数据的同名属性。
 * 访问代理数据的 `非内部` 属性（也就是 `node[VALUE]` 的属性）时，会返回对应的 `StoreNodeProxy`。
 */
type StoreNodeProxy<V> = StoreNodeRaw<V> & Children<V>

const INTERNAL_KEYS = new Set<PropertyKey>([
  VALUE,
  KEY,
  PARENT,
  CHILDREN,
  OBSERVERS,
])

const handler: ProxyHandler<Record<PropertyKey, unknown>> = {
  get(target, key, receiver) {
    if (INTERNAL_KEYS.has(key)) return target[key]
    target[CHILDREN] = target[CHILDREN] || {}
    const children = target[CHILDREN] as Record<PropertyKey, unknown>
    return (
      children[key] ||
      (children[key] = createStore(
        (target[VALUE] as Record<PropertyKey, unknown>)[key],
        key,
        receiver,
      ))
    )
  },
}

export function createStore<V>(value: V): StoreNodeProxy<V>
export function createStore<
  V,
  K extends PropertyKey,
  PV extends Record<K, V> = Record<K, V>,
>(value: V, key: K, parent: StoreNodeProxy<PV>): StoreNodeProxy<V>
export function createStore<
  V,
  K extends PropertyKey = never,
  PV extends Record<K, V> = Record<K, V>,
>(value: V, key?: K, parent?: StoreNodeProxy<PV>): StoreNodeProxy<V> {
  const node: Record<PropertyKey, unknown> = { [VALUE]: value }
  if (key !== undefined && parent !== undefined) {
    node[KEY] = key
    node[PARENT] = parent
  }
  return new Proxy(node, handler) as StoreNodeProxy<V>
}

export function readStore<V>(node: StoreNodeProxy<V>): V {
  track(node)
  return node[VALUE]
}

export function writeStore<V>(
  node: StoreNodeProxy<V>,
  value: V | ((value: V) => V),
): void {
  if (typeof value === 'function') {
    value = (value as (value: V) => V)(node[VALUE])
  }
  node[VALUE] = value
  if (PARENT in node) {
    node[PARENT]![VALUE][node[KEY]!] = value
  }
  trigger(node)
}

interface Observer<V> {
  value: V
  [STORES]?: Set<StoreNodeProxy<any>>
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

export function track(node: StoreNodeProxy<any>): void {
  if (ActiveObserver) {
    const observers = node[OBSERVERS] ?? (node[OBSERVERS] = new Set())
    observers.add(ActiveObserver)

    const stores =
      ActiveObserver[STORES] ?? (ActiveObserver[STORES] = new Set())
    stores.add(node)

    if (PARENT in node) {
      track(node[PARENT]!)
    }
  }
}

export function trigger(node: StoreNodeProxy<any>): void {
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
