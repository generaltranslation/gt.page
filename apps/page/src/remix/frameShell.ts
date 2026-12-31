import { locale } from '../editor/locale.ts';
import { selectAllEvent } from '../editor/pageDocument.ts';

// Only this fixed bootstrap runs in the sandbox. The opaque frame receives both
// source and data through a private port, never as interpolated HTML.
export function frameShell(origin: string) {
  return `<!doctype html>
<html lang="${locale}">
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: ${origin}/landscape.svg; font-src ${origin}/fonts/; worker-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'">
<style>html,body,#root{height:100%;margin:0}</style>
<div id="root"></div>
<script>
  function connect(e) {
    if (e.source !== parent || e.data !== 'gt.page:connect' || !e.ports[0]) return
    removeEventListener('message', connect)
    const port = e.ports[0]
    const send = (type, value) => port.postMessage({type, value})
    // Runtime errors can contain draft text. Send only a failure signal.
    const fail = () => send('error')
    addEventListener('error', e => { if (e.error) fail() })
    addEventListener('unhandledrejection', fail)
    port.onmessage = ({data}) => {
      try {
        const {build, theme, ...initial} = data
        document.documentElement.dataset.theme = theme
        const style = document.createElement('style')
        style.textContent = build.css
        document.head.append(style)
        new Function(build.js)()
        let pending
        function runRules(text) {
          if (pending) return Promise.reject()
          return new Promise(resolve => {
            pending = resolve
            send('rules', text)
          })
        }
        let pendingCode
        function highlightCode(blocks) {
          if (pendingCode) return Promise.resolve([])
          return new Promise(resolve => {
            send('highlight', blocks)
            pendingCode = resolve
          }).catch(() => [])
        }
        function Editor() {
          const [props, setProps] = React.useState(initial)
          const merge = patch => setProps(prev => ({...prev, ...patch}))
          React.useLayoutEffect(() => {
            port.onmessage = ({data}) => {
              if (data === '${selectAllEvent}') return document.dispatchEvent(new Event(data))
              if (data.ruleResult) {
                pending?.(data.ruleResult)
                pending = undefined
                return
              }
              if (data.codeResult) {
                pendingCode?.(data.codeResult)
                pendingCode = undefined
                return
              }
              if (data.theme !== undefined) document.documentElement.dataset.theme = data.theme
              const {theme, name, ...patch} = data
              if (name === undefined) merge(patch)
              else setProps(prev => ({...prev, ...patch, doc: {...prev.doc, title: name}}))
            }
            send('ready')
          }, [])
          return React.createElement(Page, {
            ...props,
            runRules,
            highlightCode,
            onChange(update) {
              setProps(prev => ({...prev, doc:{...prev.doc, ...update}}))
              send('edit', update)
            },
            onSettings(settings) { merge({settings}); send('settings', settings) },
            onPanel(panel) { merge({panel}); send('panel', panel) },
            onWritingWidth(width) { send('writingWidth', width) }
          })
        }
        createRoot(document.getElementById('root'), {onUncaughtError:fail}).render(React.createElement(Editor))
      } catch { fail() }
    }
    send('connected')
  }
  addEventListener('message', connect)
</script>`;
}
