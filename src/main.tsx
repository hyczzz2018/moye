import { createRoot } from 'react-dom/client'
import { App } from './App'
import './style.css'
import './prose.css'
import './workspace.css'

function blockNavigation(event: MouseEvent) {
  // Document links are editable, but must never replace the app in the WebView.
  if (event.target instanceof Element && event.target.closest('.tiptap a')) event.preventDefault()
}
document.addEventListener('click', blockNavigation)
document.addEventListener('auxclick', blockNavigation)
document.addEventListener('dragover', event => event.preventDefault())
document.addEventListener('drop', event => event.preventDefault())

createRoot(document.getElementById('root')!).render(<App />)
