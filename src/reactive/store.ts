export const VALUE = Symbol('VALUE')
export const KEY = Symbol('KEY')
export const PARENT = Symbol('PARENT')
export const CHILDREN = Symbol('CHILDREN')

type IfNever<T, Y = true, N = false> = [T] extends [never] ? Y : N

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
   * 这种情况下，我们在 `write` 时，会同时写入 `node[PARENT][VALUE][node[KEY]]` 和 `node[VALUE]`。
   */
  [VALUE]: V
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
       * 在依赖收集过程中，当通过 `read(store)` 读取当前节点的值时，不仅会收集当前节点，还会递归收集当前节点的父节点。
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
      (children[key] = create(
        (target[VALUE] as Record<PropertyKey, unknown>)[key],
        key,
        receiver,
      ))
    )
  },
}

function create<V>(value: V): StoreNodeProxy<V>
function create<
  V,
  K extends PropertyKey,
  PV extends Record<K, V> = Record<K, V>,
>(value: V, key: K, parent: StoreNodeProxy<PV>): StoreNodeProxy<V, K, PV>
function create<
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

function read<V>(node: StoreNodeProxy<V>): V {
  return node[VALUE]
}

function write<V>(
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
}

export { create, read, write }
export type { StoreNodeProxy }
