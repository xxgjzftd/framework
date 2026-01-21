import { describe, expect, test } from 'vitest'

import { get, isObject, set } from '../src/utils'

describe('isObject', () => {
  test('普通对象返回 true', () => {
    expect(isObject({})).toBe(true)
    expect(isObject({ a: 1 })).toBe(true)
  })

  test('数组返回 true', () => {
    expect(isObject([])).toBe(true)
    expect(isObject([1, 2, 3])).toBe(true)
  })

  test('null 返回 false', () => {
    expect(isObject(null)).toBe(false)
  })

  test('undefined 返回 false', () => {
    expect(isObject(undefined)).toBe(false)
  })

  test('基础类型返回 false', () => {
    expect(isObject(42)).toBe(false)
    expect(isObject('string')).toBe(false)
    expect(isObject(true)).toBe(false)
    expect(isObject(Symbol('sym'))).toBe(false)
  })
})

describe('get', () => {
  test('空路径返回源对象', () => {
    const source = { a: 1 }
    expect(get(source, [])).toBe(source)
  })

  test('获取根级属性值', () => {
    const source = { a: 1, b: 2 }
    expect(get(source, ['a'])).toBe(1)
    expect(get(source, ['b'])).toBe(2)
  })

  test('获取深层嵌套值', () => {
    const source = { a: { b: { c: 'deep' } } }
    expect(get(source, ['a', 'b', 'c'])).toBe('deep')
  })

  test('路径不存在时返回 undefined', () => {
    const source = { a: 1 }
    expect(get(source, ['b'])).toBeUndefined()
    expect(get(source, ['a', 'b', 'c'])).toBeUndefined()
  })

  test('中间值不是对象时返回 undefined', () => {
    const source = { a: 1 }
    expect(get(source, ['a', 'b'])).toBeUndefined()
  })

  test('支持数组索引访问', () => {
    const source = { arr: [10, 20, 30] }
    expect(get(source, ['arr', 0])).toBe(10)
    expect(get(source, ['arr', 2])).toBe(30)
  })

  test('源为 null 时返回 undefined', () => {
    expect(get(null, ['a'])).toBeUndefined()
  })
})

describe('set', () => {
  test('空路径不做任何操作', () => {
    const source = { a: 1 }
    set(source, [], 999)
    expect(source).toBe(source)
  })

  test('设置根级属性值', () => {
    const source: Record<string, unknown> = { a: 1 }
    set(source, ['b'], 2)
    expect(source.b).toBe(2)
  })

  test('覆盖已有值', () => {
    const source = { a: 1 }
    set(source, ['a'], 100)
    expect(source.a).toBe(100)
  })

  test('设置深层嵌套值', () => {
    const source = { a: { b: { c: 1 } } }
    set(source, ['a', 'b', 'c'], 'updated')
    expect(source.a.b.c).toBe('updated')
  })

  test('自动创建缺失的中间对象', () => {
    const source: Record<string, unknown> = {}
    set(source, ['a', 'b', 'c'], 'value')
    expect(source).toEqual({ a: { b: { c: 'value' } } })
  })

  test('下一个 key 为数字时自动创建数组', () => {
    const source: Record<string, unknown> = {}
    set(source, ['arr', 0], 'first')
    expect(Array.isArray(source.arr)).toBe(true)
    expect((source.arr as unknown[])[0]).toBe('first')
  })

  test('混合对象和数组路径', () => {
    const source: Record<string, unknown> = {}
    set(source, ['data', 0, 'name'], 'test')
    expect(source).toEqual({ data: [{ name: 'test' }] })
  })

  test('在已有数组中设置值', () => {
    const source = { arr: [1, 2, 3] }
    set(source, ['arr', 1], 99)
    expect(source.arr).toEqual([1, 99, 3])
  })
})
