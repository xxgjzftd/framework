import { insert } from './component'
import { TodoApp } from './todo'

// eslint-disable-next-line @typescript-eslint/no-non-null-assertion
insert(TodoApp(), document.getElementById('app')!)
