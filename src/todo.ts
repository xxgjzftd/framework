import { insert, type ParentProps, WithSignal } from './component'
import {
  createComputed,
  createEffect,
  createStore,
  isSignal,
  type Signal,
} from './reactive'

type ButtonProps = ParentProps<{ onClick?: VoidFunction }>

interface Todo {
  completed: boolean
  id: number
  text: string
}

export function TodoApp() {
  const todos = createStore([] as Todo[])

  const container = document.createElement('div')
  const ul = document.createElement('ul')
  container.appendChild(ul)

  const cache = new Map<number, HTMLLIElement>()
  const list = createComputed(() => {
    return todos().map((it, index) => {
      if (!cache.has(it.id)) {
        const li = Todo({
          completed: todos[index].completed,
          text: todos[index].text,
        })
        cache.set(it.id, li)
        return li
      } else {
        return cache.get(it.id)
      }
    })
  })
  insert(list, ul)

  let id = 1
  const addTodo = () => {
    todos((prev) => {
      return [...prev, { completed: false, id: id++, text: 'New Todo' }]
    })
  }
  container.appendChild(
    Button({
      children: 'Add Todo',
      onClick: () => {
        addTodo()
      },
    }),
  )

  return container
}

function Button(props: ButtonProps) {
  const el = document.createElement('button')

  insert(props.children, el)

  if (props.onClick) {
    el.addEventListener('click', props.onClick)
  }

  return el
}

function Todo(props: WithSignal<{ completed: boolean; text: string }>) {
  const el = document.createElement('li')

  const text = document.createElement('span')
  insert(props.text, text)
  el.appendChild(text)

  const checkbox = document.createElement('input')
  checkbox.type = 'checkbox'
  if (isSignal(props.completed)) {
    createEffect(() => {
      checkbox.checked = (props.completed as Signal<boolean>)()
    })
  } else {
    checkbox.checked = props.completed
  }
  el.appendChild(checkbox)

  return el
}
