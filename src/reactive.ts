export const VALUE = Symbol('VALUE')
export const KEY = Symbol('KEY')
export const PARENT = Symbol('PARENT')
export const CHILDREN = Symbol('CHILDREN')
export const OBSERVERS = Symbol('OBSERVERS')
export const STORES = Symbol('STORES')

export type NoInfer<T extends any> = [T][T extends any ? 0 : never]
export type IfNever<T, Y = true, N = false> = [T] extends [never] ? Y : N

type Children<T> = T extends object
  ? { [K in keyof T]-?: StoreNodeProxy<T[K], K, T> }
  : {}

/**
 * `StoreNode` 的原始数据。
 */
type StoreNodeRaw<
  V,
  K extends PropertyKey = never,
  PV extends Record<K, V> = never,
> = {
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
  [OBSERVERS]?: Set<Observer<unknown>>
} & (V extends object
  ? {
      /**
       * 当前节点的子节点。
       *
       * 缓存已经创建的子节点。
       */
      [CHILDREN]?: Children<V>
    }
  : {}) &
  IfNever<
    K,
    {},
    {
      /**
       * 当前节点在父节点中的键。
       *
       * 用于读写当前节点的值。
       * 当前节点为根节点时，`[KEY]` 不存在。
       */
      [KEY]: K

      /**
       * 当前节点的父节点。
       *
       * 用于读写当前节点的值。
       * 当前节点为根节点时，`[PARENT]` 不存在。
       * 在依赖收集过程中，当通过 `readStore(store)` 读取当前节点的值时，不仅会收集当前节点，还会递归收集当前节点的父节点。
       */
      [PARENT]: StoreNodeProxy<PV>
    }
  >

/**
 * `StoreNode` 的代理数据。
 *
 * 访问代理数据的 `内部` 属性，相当于访问原始数据的同名属性。
 * 访问代理数据的 `非内部` 属性（也就是 `node[VALUE]` 的属性）时，会返回对应的 `StoreNodeProxy`。
 */
type StoreNodeProxy<
  V,
  K extends PropertyKey = never,
  PV extends Record<K, V> = Record<K, V>,
> = StoreNodeRaw<V, K, PV> & Children<V>

const INTERNAL_KEYS = new Set<PropertyKey>([VALUE, KEY, PARENT, CHILDREN])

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
>(value: V, key: K, parent: StoreNodeProxy<PV>): StoreNodeProxy<V, K, PV>
export function createStore<
  V,
  K extends PropertyKey = never,
  PV extends Record<K, V> = Record<K, V>,
>(value: V, key?: K, parent?: StoreNodeProxy<PV>): StoreNodeProxy<V, K, PV> {
  const node: Record<PropertyKey, unknown> = { [VALUE]: value }
  if (key !== undefined && parent !== undefined) {
    node[KEY] = key
    node[PARENT] = parent
  }
  return new Proxy(node, handler) as StoreNodeProxy<V, K, PV>
}

export function readStore<V>(node: StoreNodeProxy<V>): V {
  track(node)
  return node[VALUE]
}

export function writeStore<V>(
  node: StoreNodeProxy<V> | StoreNodeProxy<V, PropertyKey>,
  value: V | ((value: V) => V),
): void {
  if (typeof value === 'function') {
    value = (value as (value: V) => V)(node[VALUE])
  }
  node[VALUE] = value
  if (PARENT in node) {
    node[PARENT][VALUE][node[KEY]] = value
  }
  trigger(node)
}

interface Observer<V> {
  value: V
  [STORES]?: Set<StoreNodeProxy<unknown>>
  fn: (prev: V) => V
}

type ObserverFunction<P, N extends P = P> = (prev: P) => N

export let ActiveObserver: Observer<unknown> | null = null

export function createObserver<V>(
  fn: ObserverFunction<undefined | NoInfer<V>, V>,
): Observer<V>
export function createObserver<V>(
  fn: ObserverFunction<NoInfer<V>, V>,
  init: V,
): Observer<V>
export function createObserver<V>(
  fn: ObserverFunction<undefined | NoInfer<V>, V>,
  init?: V,
): Observer<V> {
  const observer = { fn, value: init } as Observer<unknown>
  runObserver(observer)
  return observer as Observer<V>
}

export function track(
  node: StoreNodeProxy<unknown> | StoreNodeProxy<unknown, PropertyKey>,
): void {
  if (ActiveObserver) {
    const observers = node[OBSERVERS] ?? (node[OBSERVERS] = new Set())
    observers.add(ActiveObserver)

    const stores =
      ActiveObserver[STORES] ?? (ActiveObserver[STORES] = new Set())
    stores.add(node)

    if (PARENT in node) {
      track(node[PARENT])
    }
  }
}

export function trigger(node: StoreNodeProxy<unknown>): void {
  if (node[OBSERVERS]) {
    for (const observer of node[OBSERVERS]) {
      runObserver(observer)
    }
  }
}

export function cleanObserver(observer: Observer<unknown>): void {
  if (observer[STORES]) {
    for (const store of observer[STORES]!) {
      store[OBSERVERS]?.delete(observer)
    }
    observer[STORES] = undefined
  }
}

export function runObserver(observer: Observer<unknown>): void {
  cleanObserver(observer)
  const prevActiveObserver = ActiveObserver
  ActiveObserver = observer
  observer.value = observer.fn(observer.value)
  ActiveObserver = prevActiveObserver
}
