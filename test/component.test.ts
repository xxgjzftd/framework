import { describe, expect, test, vi } from 'vitest'

import { insert, mount } from '../src/component'
import { createStore } from '../src/reactive'

describe('mount', () => {
  describe('处理空值', () => {
    test('null 返回空数组', () => {
      const container = document.createElement('div')
      const result = mount(null, container, null)
      expect(result).toHaveLength(0)
    })

    test('undefined 返回空数组', () => {
      const container = document.createElement('div')
      const result = mount(undefined, container, null)
      expect(result).toHaveLength(0)
    })
  })

  describe('处理布尔值', () => {
    test('false 返回空数组', () => {
      const container = document.createElement('div')
      const result = mount(false, container, null)
      expect(result).toHaveLength(0)
    })

    test('true 返回空数组', () => {
      const container = document.createElement('div')
      const result = mount(true, container, null)
      expect(result).toHaveLength(0)
    })
  })

  describe('处理字符串', () => {
    test('普通字符串转换为文本节点', () => {
      const container = document.createElement('div')
      const result = mount('hello', container, null)
      expect(result).toHaveLength(1)
      expect(result[0]).toBeInstanceOf(Text)
      expect(result[0].textContent).toBe('hello')
    })

    test('空字符串转换为文本节点', () => {
      const container = document.createElement('div')
      const result = mount('', container, null)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('')
    })

    test('包含特殊字符的字符串', () => {
      const container = document.createElement('div')
      const result = mount('<div>test</div>', container, null)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('<div>test</div>')
    })
  })

  describe('处理数字', () => {
    test('整数转换为文本节点', () => {
      const container = document.createElement('div')
      const result = mount(42, container, null)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('42')
    })

    test('小数转换为文本节点', () => {
      const container = document.createElement('div')
      const result = mount(3.14, container, null)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('3.14')
    })

    test('零转换为文本节点', () => {
      const container = document.createElement('div')
      const result = mount(0, container, null)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('0')
    })

    test('负数转换为文本节点', () => {
      const container = document.createElement('div')
      const result = mount(-100, container, null)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('-100')
    })
  })

  describe('处理 Node', () => {
    test('元素节点直接返回', () => {
      const container = document.createElement('div')
      const node = document.createElement('div')
      const result = mount(node, container, null)
      expect(result).toHaveLength(1)
      expect(result[0]).toBe(node)
    })

    test('文本节点直接返回', () => {
      const container = document.createElement('div')
      const textNode = document.createTextNode('test')
      const result = mount(textNode, container, null)
      expect(result).toHaveLength(1)
      expect(result[0]).toBe(textNode)
    })
  })

  describe('处理数组', () => {
    test('空数组返回空数组', () => {
      const container = document.createElement('div')
      const result = mount([], container, null)
      expect(result).toEqual([])
    })

    test('字符串数组转换为多个文本节点', () => {
      const container = document.createElement('div')
      const result = mount(['a', 'b', 'c'], container, null)
      expect(result).toHaveLength(3)
      expect(result[0].textContent).toBe('a')
      expect(result[1].textContent).toBe('b')
      expect(result[2].textContent).toBe('c')
    })

    test('混合类型数组', () => {
      const container = document.createElement('div')
      const node = document.createElement('span')
      const result = mount(['text', 123, node], container, null)
      expect(result).toHaveLength(3)
      expect(result[0].textContent).toBe('text')
      expect(result[1].textContent).toBe('123')
      expect(result[2]).toBe(node)
    })

    test('嵌套数组扁平化', () => {
      const container = document.createElement('div')
      const result = mount([['a', 'b'], ['c']], container, null)
      expect(result).toHaveLength(3)
      expect(result[0].textContent).toBe('a')
      expect(result[1].textContent).toBe('b')
      expect(result[2].textContent).toBe('c')
    })

    test('数组中 null/undefined/boolean 不产生节点', () => {
      const container = document.createElement('div')
      const result = mount(['a', null, 'b', undefined, true], container, null)
      expect(result).toHaveLength(2)
      expect(result[0].textContent).toBe('a')
      expect(result[1].textContent).toBe('b')
    })
  })

  describe('处理 Signal', () => {
    test('Signal 初始值被正确解析', () => {
      const container = document.createElement('div')
      const store = createStore('hello')
      const result = mount(store, container, null)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('hello')
    })

    test('Signal 包含数字', () => {
      const container = document.createElement('div')
      const store = createStore(42)
      const result = mount(store, container, null)
      expect(result).toHaveLength(1)
      expect(result[0].textContent).toBe('42')
    })

    test('Signal 包含 null 返回注释节点（占位符）', () => {
      const container = document.createElement('div')
      const store = createStore(null)
      const result = mount(store, container, null)
      expect(result).toHaveLength(1)
      expect(result[0].nodeType).toBe(Node.COMMENT_NODE)
    })

    test('Signal 包含数组', () => {
      const container = document.createElement('div')
      const store = createStore(['a', 'b'])
      const result = mount(store, container, null)
      expect(result).toHaveLength(2)
      expect(result[0].textContent).toBe('a')
      expect(result[1].textContent).toBe('b')
    })
  })

  describe('边界情况', () => {
    test('无效类型输出警告并返回空数组', () => {
      const container = document.createElement('div')
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
        /* empty */
      })
      // @ts-expect-error 测试传入无效对象类型的行为
      const result = mount({ invalid: 'object' }, container, null)
      expect(result).toEqual([])
      expect(warnSpy).toHaveBeenCalledWith('Invalid renderable: ', {
        invalid: 'object',
      })
      warnSpy.mockRestore()
    })

    test('Symbol 类型输出警告并返回空数组', () => {
      const container = document.createElement('div')
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
        /* empty */
      })
      const sym = Symbol('test')
      // @ts-expect-error 测试传入 Symbol 类型的行为
      const result = mount(sym, container, null)
      expect(result).toEqual([])
      expect(warnSpy).toHaveBeenCalled()
      warnSpy.mockRestore()
    })
  })
})

describe('insert', () => {
  test('渲染字符串到空容器', () => {
    const container = document.createElement('div')
    insert('hello', container)
    expect(container.childNodes).toHaveLength(1)
    expect(container.textContent).toBe('hello')
  })

  test('渲染数组', () => {
    const container = document.createElement('div')
    insert(['a', 'b', 'c'], container)
    expect(container.childNodes).toHaveLength(3)
    expect(container.textContent).toBe('abc')
  })

  test('渲染元素节点', () => {
    const container = document.createElement('div')
    const span = document.createElement('span')
    span.textContent = 'test'
    insert(span, container)
    expect(container.childNodes).toHaveLength(1)
    expect(container.firstChild).toBe(span)
  })

  test('渲染 null 不产生节点', () => {
    const container = document.createElement('div')
    insert(null, container)
    expect(container.childNodes).toHaveLength(0)
  })
})

describe('patch (通过 Signal 响应式更新测试)', () => {
  describe('文本节点复用', () => {
    test('文本内容更新时复用节点', () => {
      const container = document.createElement('div')
      const store = createStore('hello')
      insert(store, container)

      const originalNode = container.firstChild
      expect(originalNode?.textContent).toBe('hello')

      store('world')
      expect(container.firstChild).toBe(originalNode)
      expect(container.firstChild?.textContent).toBe('world')
    })

    test('多次更新持续复用同一节点', () => {
      const container = document.createElement('div')
      const store = createStore('a')
      insert(store, container)

      const originalNode = container.firstChild
      store('b')
      store('c')
      store('d')
      expect(container.firstChild).toBe(originalNode)
      expect(container.firstChild?.textContent).toBe('d')
    })
  })

  describe('注释节点复用', () => {
    test('null 切换为 undefined 复用注释节点', () => {
      const container = document.createElement('div')
      const store = createStore<null | undefined>(null)
      insert(store, container)

      const originalNode = container.firstChild
      expect(originalNode?.nodeType).toBe(Node.COMMENT_NODE)

      store(undefined)
      expect(container.firstChild).toBe(originalNode)
    })

    test('false 切换为 true 复用注释节点', () => {
      const container = document.createElement('div')
      const store = createStore<boolean>(false)
      insert(store, container)

      const originalNode = container.firstChild
      store(true)
      expect(container.firstChild).toBe(originalNode)
    })
  })

  describe('类型切换', () => {
    test('文本切换为 null（注释节点替换）', () => {
      const container = document.createElement('div')
      const store = createStore<null | string>('hello')
      insert(store, container)

      expect(container.firstChild?.nodeType).toBe(Node.TEXT_NODE)
      store(null)
      expect(container.firstChild?.nodeType).toBe(Node.COMMENT_NODE)
    })

    test('null 切换为文本', () => {
      const container = document.createElement('div')
      const store = createStore<null | string>(null)
      insert(store, container)

      expect(container.firstChild?.nodeType).toBe(Node.COMMENT_NODE)
      store('hello')
      expect(container.firstChild?.nodeType).toBe(Node.TEXT_NODE)
      expect(container.textContent).toBe('hello')
    })

    test('数字切换为字符串复用文本节点', () => {
      const container = document.createElement('div')
      const store = createStore<number | string>(42)
      insert(store, container)

      const originalNode = container.firstChild
      store('text')
      expect(container.firstChild).toBe(originalNode)
      expect(container.textContent).toBe('text')
    })
  })

  describe('列表操作', () => {
    test('列表项内容更新', () => {
      const container = document.createElement('div')
      const store = createStore(['a', 'b', 'c'])
      insert(store, container)

      const nodes = Array.from(container.childNodes)
      expect(nodes).toHaveLength(3)

      store(['x', 'y', 'z'])
      expect(container.childNodes).toHaveLength(3)
      // 文本节点被复用
      expect(container.childNodes[0]).toBe(nodes[0])
      expect(container.childNodes[1]).toBe(nodes[1])
      expect(container.childNodes[2]).toBe(nodes[2])
      expect(container.textContent).toBe('xyz')
    })

    test('列表长度增加', () => {
      const container = document.createElement('div')
      const store = createStore(['a', 'b'])
      insert(store, container)

      store(['a', 'b', 'c', 'd'])
      expect(container.childNodes).toHaveLength(4)
      expect(container.textContent).toBe('abcd')
    })

    test('列表长度减少', () => {
      const container = document.createElement('div')
      const store = createStore(['a', 'b', 'c', 'd'])
      insert(store, container)

      store(['a', 'b'])
      expect(container.childNodes).toHaveLength(2)
      expect(container.textContent).toBe('ab')
    })

    test('列表完全替换', () => {
      const container = document.createElement('div')
      const store = createStore(['a', 'b'])
      insert(store, container)

      store(['x', 'y', 'z'])
      expect(container.childNodes).toHaveLength(3)
      expect(container.textContent).toBe('xyz')
    })
  })

  describe('元素节点引用复用', () => {
    test('相同引用的元素节点保持不变', () => {
      const container = document.createElement('div')
      const span1 = document.createElement('span')
      const span2 = document.createElement('span')
      span1.textContent = '1'
      span2.textContent = '2'

      const store = createStore<Node[]>([span1, span2])
      insert(store, container)

      expect(container.childNodes[0]).toBe(span1)
      expect(container.childNodes[1]).toBe(span2)

      // 交换顺序
      store([span2, span1])
      expect(container.childNodes[0]).toBe(span2)
      expect(container.childNodes[1]).toBe(span1)
    })

    test('部分节点替换', () => {
      const container = document.createElement('div')
      const span1 = document.createElement('span')
      const span2 = document.createElement('span')
      const span3 = document.createElement('span')
      span1.textContent = '1'
      span2.textContent = '2'
      span3.textContent = '3'

      const store = createStore<Node[]>([span1, span2])
      insert(store, container)

      store([span1, span3])
      expect(container.childNodes[0]).toBe(span1)
      expect(container.childNodes[1]).toBe(span3)
    })
  })

  describe('混合场景', () => {
    test('文本和元素混合', () => {
      const container = document.createElement('div')
      const span = document.createElement('span')
      span.textContent = 'span'

      const store = createStore<(Node | string)[]>(['text', span])
      insert(store, container)

      expect(container.textContent).toBe('textspan')

      store([span, 'text'])
      expect(container.childNodes[0]).toBe(span)
      expect(container.childNodes[1].textContent).toBe('text')
    })

    test('条件渲染：显示/隐藏切换', () => {
      const container = document.createElement('div')
      const store = createStore<null | string>('visible')
      insert(store, container)

      expect(container.textContent).toBe('visible')

      store(null)
      expect(container.firstChild?.nodeType).toBe(Node.COMMENT_NODE)

      store('visible again')
      expect(container.textContent).toBe('visible again')
    })
  })

  describe('保持锚点位置', () => {
    test('Signal 节点之后的兄弟节点位置不变', () => {
      const container = document.createElement('div')
      const before = document.createTextNode('before-')
      const after = document.createTextNode('-after')
      container.appendChild(before)
      container.appendChild(after)

      const store = createStore('middle')
      // 手动在 before 和 after 之间插入 signal 节点
      const nodes = mount(store, container, after)
      expect(nodes).toHaveLength(1)

      expect(container.textContent).toBe('before-middle-after')

      store('changed')
      expect(container.textContent).toBe('before-changed-after')
      expect(container.childNodes[0]).toBe(before)
      expect(container.childNodes[2]).toBe(after)
    })
  })
})
