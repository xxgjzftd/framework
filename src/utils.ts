export function isObject(
  value: unknown,
): value is Record<PropertyKey, unknown> {
  return typeof value === 'object' && value !== null
}

export function get(source: unknown, path: readonly PropertyKey[]): unknown {
  let current: unknown = source

  for (const key of path) {
    if (!isObject(current)) {
      return
    }
    current = (current as Record<PropertyKey, unknown>)[key]
  }

  return current
}

export function set(
  source: unknown,
  path: readonly PropertyKey[],
  value: unknown,
) {
  if (!path.length) return

  let current = source as Record<PropertyKey, unknown>

  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i]
    const next = current[key]

    if (!isObject(next)) {
      current[key] = typeof path[i + 1] === 'number' ? [] : {}
    }

    current = current[key] as Record<PropertyKey, unknown>
  }

  current[path[path.length - 1]] = value
}
