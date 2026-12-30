import { useEffect, useLayoutEffect, useRef } from 'react';
import { locale, UserError, userMessage } from '../editor/locale.ts';
import { previewFrame } from './messages.en-US.ts';
import { previewErrors } from './errors.ts';
import type { PageProps } from '../editor/Page';
import { validCodeBlocks } from '../editor/codeBlocks.ts';
import {
  bindSelectAll,
  isBlankPage,
  selectAllEvent,
} from '../editor/pageDocument';
import { schema } from '../editor/schema';
import type { Settings } from '../grading/document';
import { readSettings } from '../library/settings';

type Props = PageProps & {
  build: { js: string; css: string };
  theme: string;
  onError: (error: string) => void;
  onReady: () => void;
};

// Only this fixed bootstrap runs in srcdoc. The opaque frame receives both
// source and data through a private port, never as interpolated HTML.
function shell(origin: string) {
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

function frameSettings(settings: Settings) {
  // Older saved editors expect an array even when no rules are configured.
  return { ...settings, rules: settings.rules ?? [] };
}

function checkedEdit({ title, content }: Parameters<PageProps['onChange']>[0]) {
  const edit: Parameters<PageProps['onChange']>[0] = {};
  if (title !== undefined) {
    if (typeof title !== 'string')
      throw new UserError(previewErrors.invalidTitle);
    edit.title = title;
  }
  if (content !== undefined) {
    const node = schema.nodeFromJSON(content);
    if (node.type !== schema.topNodeType)
      throw new UserError(previewErrors.invalidDocument);
    node.check();
    edit.content = node.toJSON();
  }
  if (!Object.keys(edit).length) throw new UserError(previewErrors.emptyEdit);
  return edit;
}

// The owner remounts this frame for every document or build change. An edit
// never requires sending the whole document back to the frame on each key.
export default function Frame(props: Props) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const current = useRef(props);
  const port = useRef<MessagePort | null>(null);
  const sent = useRef<Props | null>(null);
  const ready = useRef(false);

  function sync() {
    const prev = sent.current;
    const next = current.current;
    if (!ready.current || !prev) return;
    const patch: Partial<Props> & { name?: string } = {};
    if (prev.doc.title !== next.doc.title) patch.name = next.doc.title;
    if (prev.theme !== next.theme) patch.theme = next.theme;
    if (prev.panel !== next.panel) patch.panel = next.panel;
    if (prev.writingWidth !== next.writingWidth)
      patch.writingWidth = next.writingWidth;
    if (prev.settings !== next.settings)
      patch.settings = frameSettings(next.settings);
    if (prev.jump !== next.jump) patch.jump = next.jump;
    if (Object.keys(patch).length) port.current?.postMessage(patch);
    sent.current = next;
  }

  useLayoutEffect(() => {
    current.current = props;
    sync();
  });
  useEffect(() => {
    const frame = iframe.current!;
    const unbind = bindSelectAll(frame, () => {
      if (!ready.current) return;
      frame.focus({ preventScroll: true });
      port.current?.postMessage(selectAllEvent);
    });
    return () => {
      unbind();
      // Strict Mode can replay this effect after WebKit has already connected.
      // The same frame won't fire load again to replace a closed port.
      if (frame.isConnected) return;
      port.current?.close();
      port.current = null;
      sent.current = null;
      ready.current = false;
    };
  }, []);

  function connect(frame: HTMLIFrameElement) {
    // A subsequent navigation inside the sandbox must not reattach the host.
    if (port.current || !frame.contentWindow) return;
    const { port1, port2 } = new MessageChannel();
    let checking = false;
    let highlighting = false;
    port.current = port1;
    port1.onmessage = ({ data }) => {
      if (port.current !== port1 || !frame.isConnected || !data) return;
      const host = current.current;
      try {
        switch (data.type) {
          case 'connected': {
            if (sent.current) return;
            sent.current = host;
            const { build, theme, settings, panel, jump, doc } = host;
            // A sandboxed editor can focus its own caret once the host has
            // moved focus into the frame for a new, blank document.
            if (isBlankPage(doc.content)) frame.focus({ preventScroll: true });
            // Saved editors still refer to the same font files on the old host.
            const css = build.css.replaceAll(
              'https://generaltranslation.com/_next/static/immutable/media/Katagami',
              '/fonts/Katagami'
            );
            port1.postMessage({
              build: { js: build.js, css },
              theme,
              settings: frameSettings(settings),
              panel,
              writingWidth: host.writingWidth,
              jump,
              doc: {
                id: doc.id,
                title: doc.title,
                content: doc.content,
              },
            });
            break;
          }
          case 'ready':
            if (ready.current) return;
            ready.current = true;
            sync();
            host.onReady();
            break;
          case 'edit':
            host.onChange(checkedEdit(data.value));
            break;
          case 'highlight': {
            if (highlighting) return;
            const blocks: unknown = data.value;
            if (!host.highlightCode || !validCodeBlocks(blocks)) {
              port1.postMessage({ codeResult: [] });
              return;
            }
            highlighting = true;
            void host
              .highlightCode(blocks)
              .catch(() => [])
              .then((codeResult) => {
                highlighting = false;
                if (port.current === port1) port1.postMessage({ codeResult });
              });
            break;
          }
          case 'rules': {
            // An isolated editor may request a check. Only the host selects
            // the saved rules to run. Their source never goes to the frame.
            if (checking) return;
            const empty = { issues: [], ruleErrors: [] };
            if (!host.runRules || typeof data.value !== 'string') {
              port1.postMessage({ ruleResult: empty });
              return;
            }
            checking = true;
            void host
              .runRules(data.value)
              .catch(() => empty)
              .then((ruleResult) => {
                checking = false;
                if (port.current === port1) port1.postMessage({ ruleResult });
              });
            break;
          }
          case 'settings': {
            const settings = readSettings(data.value);
            if (!settings) throw new UserError(previewErrors.invalidSettings);
            host.onSettings(settings);
            break;
          }
          case 'panel':
            if (typeof data.value === 'boolean') host.onPanel(data.value);
            break;
          case 'writingWidth':
            if (data.value === null || Number.isFinite(data.value))
              host.onWritingWidth(data.value);
            break;
          case 'error':
            host.onError(previewErrors.load);
            break;
        }
      } catch (error) {
        host.onError(userMessage(error, previewErrors.invalidMessage));
      }
    };
    // The sandbox has an opaque origin. Only the empty channel is transferred here.
    frame.contentWindow.postMessage('gt.page:connect', '*', [port2]);
  }

  return (
    <iframe
      ref={iframe}
      className='custom-frame'
      title={previewFrame.title}
      sandbox='allow-scripts'
      referrerPolicy='no-referrer'
      srcDoc={shell(window.location.origin)}
      onLoad={(e) => connect(e.currentTarget)}
    />
  );
}
