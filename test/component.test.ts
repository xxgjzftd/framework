import { describe, expect, test, vi } from 'vitest'

import { normalizeRenderable } from '../src/component'
import { createStore } from '../src/reactive'

describe('normalizeRenderable', () => {
  describe('处理空值', () => {
    test('null 返回空数组', () => {
      const result = normalizeRenderable(null)
      expect(result).toEqual([])
    })

    test('undefined 返回空数组', () => {
      const result = normalizeRenderable(undefined)
      expect(result).toEqual([])
    })
  })

  describe('处理布尔值', () => {
    test('false 返回空数组', () => {
      const result = normalizeRenderable(false)
      expect(result).toEqual([])
    })

    test('true 返回空数组', () => {
      const result = normalizeRenderable(true)
      expect(result).toEqual([])
    })
  })

  describe('处理字符串', () => {
    test('普通字符串转换为文本节点', () => {
      const result = normalizeRenderable('hello')
      expect(result).toHaveLength(1)
      expect(result[0]).toBeInstanceOf(Text)
      expect(result[0].textContent).toBe('hello')
    })

    test('空字符串转换为文本节点', () => {
      const result = normalizeRenderable('')
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('')
    })

    test('包含特殊字符的字符串', () => {
      const result = normalizeRenderable('<div>test</div>')
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('<div>test</div>')
    })
  })

  describe('处理数字', () => {
    test('整数转换为文本节点', () => {
      const result = normalizeRenderable(42)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('42')
    })

    test('小数转换为文本节点', () => {
      const result = normalizeRenderable(3.14)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('3.14')
    })

    test('零转换为文本节点', () => {
      const result = normalizeRenderable(0)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('0')
    })

    test('负数转换为文本节点', () => {
      const result = normalizeRenderable(-100)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('-100')
    })
  })

  describe('处理 Node', () => {
    test('Node 直接返回包含该节点的数组', () => {
      const node = document.createElement('div')
      const result = normalizeRenderable(node)
      expect(result).toHaveLength(1)
      expect(result[0]).toBe(node)
    })

    test('文本节点直接返回', () => {
      const textNode = document.createTextNode('test')
      const result = normalizeRenderable(textNode)
      expect(result).toHaveLength(1)
      expect(result[0]).toBe(textNode)
    })
  })

  describe('处理数组', () => {
    test('空数组返回空数组', () => {
      const result = normalizeRenderable([])
      expect(result).toEqual([])
    })

    test('字符串数组转换为多个文本节点', () => {
      const result = normalizeRenderable(['a', 'b', 'c'])
      expect(result).toHaveLength(3)
      expect(result[0].textContent).toBe('a')
      expect(result[1].textContent).toBe('b')
      expect(result[2].textContent).toBe('c')
    })

    test('混合类型数组', () => {
      const node = document.createElement('span')
      const result = normalizeRenderable(['text', 123, node])
      expect(result).toHaveLength(3)
      expect(result[0].textContent).toBe('text')
      expect(result[1].textContent).toBe('123')
      expect(result[2]).toBe(node)
    })

    test('嵌套数组扁平化', () => {
      const result = normalizeRenderable([['a', 'b'], ['c']])
      expect(result).toHaveLength(3)
      expect(result[0].textContent).toBe('a')
      expect(result[1].textContent).toBe('b')
      expect(result[2].textContent).toBe('c')
    })

    test('数组中包含 null 和 undefined 时忽略', () => {
      const result = normalizeRenderable(['a', null, 'b', undefined, 'c'])
      expect(result).toHaveLength(3)
      expect(result[0].textContent).toBe('a')
      expect(result[1].textContent).toBe('b')
      expect(result[2].textContent).toBe('c')
    })

    test('数组中包含布尔值时忽略', () => {
      const result = normalizeRenderable(['a', true, false, 'b'])
      expect(result).toHaveLength(2)
      expect(result[0].textContent).toBe('a')
      expect(result[1].textContent).toBe('b')
    })
  })

  describe('处理 Signal', () => {
    test('Signal 初始值被正确解析', () => {
      const store = createStore('hello')
      const result = normalizeRenderable(store)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('hello')
    })

    test('Signal 包含数字', () => {
      const store = createStore(42)
      const result = normalizeRenderable(store)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('42')
    })

    test('Signal 包含 null 返回空数组', () => {
      const store = createStore(null)
      const result = normalizeRenderable(store)
      expect(result).toEqual([])
    })

    test('Signal 包含数组', () => {
      const store = createStore(['a', 'b'])
      const result = normalizeRenderable(store)
      expect(result).toHaveLength(2)
      expect(result[0].textContent).toBe('a')
      expect(result[1].textContent).toBe('b')
    })
  })

  describe('边界情况', () => {
    test('无效类型输出警告并返回空数组', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
        // 静默警告输出
      })
      // @ts-expect-error 测试传入无效对象类型的行为
      const result = normalizeRenderable({ invalid: 'object' })
      expect(result).toEqual([])
      expect(warnSpy).toHaveBeenCalledWith('Invalid renderable: ', {
        invalid: 'object',
      })
      warnSpy.mockRestore()
    })

    test('Symbol 类型输出警告并返回空数组', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
        // 静默警告输出
      })
      const sym = Symbol('test')
      // @ts-expect-error 测试传入 Symbol 类型的行为
      const result = normalizeRenderable(sym)
      expect(result).toEqual([])
      expect(warnSpy).toHaveBeenCalled()
      warnSpy.mockRestore()
    })
  })
})
