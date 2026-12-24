import { useLayoutEffect, useRef } from 'react'
import type { PageProps } from '../editor/Page'
import { schema } from '../editor/schema'
import type { Settings } from '../grading/index'

type Props = PageProps & {
  build: { js: string; css: string }
  theme: string
  onError: (error: string) => void
  onReady: () => void
}

// Only this fixed bootstrap runs in srcdoc. The opaque frame receives both
// source and data through a private port, never as interpolated HTML.
function shell(origin: string) {
  return `<!doctype html>
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: ${origin}/landscape.svg; font-src https://generaltranslation.com; worker-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'">
<style>html,body,#root{height:100%;margin:0}</style>
<div id="root"></div>
<script>
  function connect(e) {
    if (e.source !== parent || e.data !== 'gt.page:connect' || !e.ports[0]) return
    removeEventListener('message', connect)
    const port = e.ports[0]
    const send = (type, value) => port.postMessage({type, value})
    const fail = error => send('error', String(error?.message || error || 'Editor failed to load.'))
    addEventListener('error', e => { if (e.error) fail(e.error) })
    addEventListener('unhandledrejection', e => fail(e.reason))
    port.onmessage = ({data}) => {
      try {
        const {build, theme, ...initial} = data
        document.documentElement.dataset.theme = theme
        const style = document.createElement('style')
        style.textContent = build.css
        document.head.append(style)
        new Function(build.js)()
        function Editor() {
          const [props, setProps] = React.useState(initial)
          const merge = patch => setProps(prev => ({...prev, ...patch}))
          React.useLayoutEffect(() => {
            port.onmessage = ({data}) => {
              if (data.theme !== undefined) document.documentElement.dataset.theme = data.theme
              const {theme, ...patch} = data
              merge(patch)
            }
            send('ready')
          }, [])
          return React.createElement(Page, {
            ...props,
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
      } catch (error) { fail(error) }
    }
    send('connected')
  }
  addEventListener('message', connect)
</script>`
}

function checkedSettings({ target, rules, disabled }: Settings): Settings {
  if (
    !['NORMAL', 'ACCESSIBLE', 'TECHNICAL'].includes(target) ||
    !Array.isArray(disabled) ||
    !disabled.every((id) => typeof id === 'string') ||
    !Array.isArray(rules)
  )
    throw Error('Invalid writing settings.')
  return {
    target,
    disabled,
    rules: rules.map(({ id, phrase, message, replacement }) => {
      if (![id, phrase, message, replacement].every((field) => typeof field === 'string'))
        throw Error('Invalid phrase rule.')
      return { id, phrase, message, replacement }
    }),
  }
}

function checkedEdit({ title, content }: Parameters<PageProps['onChange']>[0]) {
  const edit: Parameters<PageProps['onChange']>[0] = {}
  if (title !== undefined) {
    if (typeof title !== 'string') throw Error('Invalid document title.')
    edit.title = title
  }
  if (content !== undefined) {
    const node = schema.nodeFromJSON(content)
    if (node.type !== schema.topNodeType) throw Error('Expected a document.')
    node.check()
    edit.content = node.toJSON()
  }
  if (!Object.keys(edit).length) throw Error('Empty document update.')
  return edit
}

// The owner remounts this frame for every document or build change. An edit
// never requires sending the whole document back to the frame on each key.
export default function Frame(props: Props) {
  const current = useRef(props)
  const port = useRef<MessagePort | null>(null)
  const sent = useRef<Props | null>(null)
  const ready = useRef(false)

  function sync() {
    const prev = sent.current
    const next = current.current
    if (!ready.current || !prev) return
    const patch: Partial<Props> = {}
    if (prev.theme !== next.theme) patch.theme = next.theme
    if (prev.panel !== next.panel) patch.panel = next.panel
    if (prev.writingWidth !== next.writingWidth) patch.writingWidth = next.writingWidth
    if (prev.settings !== next.settings) patch.settings = next.settings
    if (prev.jump !== next.jump) patch.jump = next.jump
    if (Object.keys(patch).length) port.current?.postMessage(patch)
    sent.current = next
  }

  useLayoutEffect(() => {
    current.current = props
    sync()
  })
  useLayoutEffect(
    () => () => {
      port.current?.close()
      port.current = null
      sent.current = null
      ready.current = false
    },
    [],
  )

  function connect(frame: HTMLIFrameElement) {
    // A subsequent navigation inside the sandbox must not reattach the host.
    if (port.current || !frame.contentWindow) return
    const { port1, port2 } = new MessageChannel()
    port.current = port1
    port1.onmessage = ({ data }) => {
      if (port.current !== port1 || !data) return
      const host = current.current
      try {
        switch (data.type) {
          case 'connected': {
            if (sent.current) return
            sent.current = host
            const { build, theme, settings, panel, jump, doc } = host
            port1.postMessage({
              build: { js: build.js, css: build.css },
              theme,
              settings,
              panel,
              writingWidth: host.writingWidth,
              jump,
              doc: {
                id: doc.id,
                title: doc.title,
                content: doc.content,
              },
            })
            break
          }
          case 'ready':
            if (ready.current) return
            ready.current = true
            sync()
            host.onReady()
            break
          case 'edit':
            host.onChange(checkedEdit(data.value))
            break
          case 'settings':
            host.onSettings(checkedSettings(data.value))
            break
          case 'panel':
            if (typeof data.value === 'boolean') host.onPanel(data.value)
            break
          case 'writingWidth':
            if (data.value === null || Number.isFinite(data.value)) host.onWritingWidth(data.value)
            break
          case 'error':
            if (typeof data.value === 'string') host.onError(data.value.slice(0, 1000))
            break
        }
      } catch (error) {
        host.onError(error instanceof Error ? error.message : 'Invalid editor message.')
      }
    }
    // The sandbox has an opaque origin. Only the empty channel is transferred here.
    frame.contentWindow.postMessage('gt.page:connect', '*', [port2])
  }

  return (
    <iframe
      className="custom-frame"
      title="Custom editor"
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={shell(window.location.origin)}
      onLoad={(e) => connect(e.currentTarget)}
    />
  )
}
