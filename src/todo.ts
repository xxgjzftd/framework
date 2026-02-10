import {
  createComputed,
  createEffect,
  createStore,
  isSignal,
  Signal,
} from './reactive'
import { insert, MaybeSignal, type ParentProps } from './render'

type ButtonProps = ParentProps<{ onClick?: VoidFunction }>

interface Todo {
  completed: boolean
  id: number
  text: string
}

export function TodoApp() {
  const el = document.createElement('div')

  const todos = createStore<Todo[]>([])
  insert(TodoList({ todos }), el)
  insert(
    Button({
      onClick: () => {
        todos((value) => [
          ...value,
          { completed: false, id: Date.now(), text: 'New todo' },
        ])
      },
    }),
    el,
  )

  return el
}

function Button(props: ButtonProps) {
  const el = document.createElement('button')

  insert(props.children, el)
  if (props.onClick) {
    el.addEventListener('click', props.onClick)
  }

  return el
}

function TodoItem(props: {
  completed: MaybeSignal<boolean>
  text: MaybeSignal<string>
}) {
  const el = document.createElement('li')
  const span = document.createElement('span')
  insert(span, el)
  insert(props.text, span)

  const checkbox = document.createElement('input')
  checkbox.type = 'checkbox'
  if (isSignal(props.completed)) {
    createEffect(() => {
      checkbox.checked = (props.completed as Signal<boolean>)()
    })
  } else {
    checkbox.checked = props.completed
  }
  insert(checkbox, el)
  return el
}

function TodoList(props: { todos: MaybeSignal<Todo[]> }) {
  const el = document.createElement('ul')

  return el
}
