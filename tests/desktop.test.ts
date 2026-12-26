import assert from 'node:assert/strict';
import test from 'node:test';
import {
  attachDesktop,
  desktopLink,
  readPairing,
} from '../src/remix/desktop.ts';
import { createEditorTools, type ToolState } from '../src/remix/editorTools.ts';
import { relay } from '../src/remix/relay.ts';
import { createToolBridge } from '../src/remix/tools.server.ts';
import { createRuleTools, type RuleState } from '../src/remix/ruleTools.ts';
import { changeRules } from '../src/remix/rules.ts';
import { createRuleEngine } from '../src/remix/ruleEngine.ts';

const origin = 'http://127.0.0.1:3010';

function invitation(channel: string) {
  const launch = desktopLink(origin, 'Open & edit → {url}', channel);
  const link = new URL(launch.href);
  assert.equal(link.protocol, 'codex:');
  assert.equal(link.searchParams.get('prompt'), launch.prompt);
  const page = new URL(launch.prompt.match(/http:\/\/\S+/)![0]);
  assert.equal(link.searchParams.get('browserUrl'), page.href);
  assert.equal(page.origin, origin);
  assert.ok(!page.search.includes(channel));
  assert.ok(page.hash.includes(channel));
  assert.doesNotMatch(launch.href, /[0-9a-f]{64}/i);
  const pairing = readPairing(page);
  assert.ok(pairing);
  assert.deepEqual(pairing, { desktop: 'chatgpt', channel });
  return pairing;
}

test('the hosted ChatGPT link opens the editor without a pairing grant', () => {
  const launch = desktopLink('https://gt.page', 'Use {url}');
  const link = new URL(launch.href);
  assert.equal(link.protocol, 'codex:');
  assert.equal(link.searchParams.get('browserUrl'), 'https://gt.page/');
  assert.equal(link.searchParams.get('prompt'), 'Use https://gt.page/');
});

test('desktop invitations require a loopback URL, ChatGPT and a UUIDv4 fragment', () => {
  const channel = crypto.randomUUID();
  for (const url of [
    'https://gt.page/?agent=chatgpt#pair=' + channel,
    origin + '/?agent=other#pair=' + channel,
    origin + '/?agent=chatgpt&pair=' + channel,
    origin + '/?agent=chatgpt#pair=invalid',
    origin + '/?agent=chatgpt#pair=00000000-0000-1000-8000-000000000000',
  ])
    assert.equal(readPairing(new URL(url)), undefined);
  assert.throws(() => desktopLink('https://gt.page', '{url}', channel));
  assert.throws(() => desktopLink('http://example.org', '{url}'));
});

test(
  'ChatGPT connections stay isolated and lose access when their respective editors disconnect',
  { timeout: 3_000 },
  async (t) => {
    const bridge = createToolBridge();
    const endings: Promise<Response>[] = [];
    t.mock.method(globalThis, 'fetch', (path: string, init: RequestInit) => {
      assert.equal(init.method, 'POST');
      assert.equal(init.redirect, 'error');
      assert.equal(init.cache, 'no-store');
      const headers = new Headers(init.headers);
      headers.set('origin', origin);
      headers.set('host', new URL(origin).host);
      const request = new Request(origin + path, { ...init, headers });
      if (path === '/mcp') return bridge.mcp(request);
      assert.equal(path, '/auth/tools');
      const response = bridge.manage(request);
      if (init.keepalive) endings.push(response);
      return response;
    });

    const engine = await createRuleEngine();
    async function pair(color: string) {
      const channel = crypto.randomUUID();
      const owner = new AbortController();
      const agent = new AbortController();
      t.after(() => {
        owner.abort();
        agent.abort();
      });
      const state: ToolState = {
        ready: false,
        failed: false,
        blocked: false,
        undoAvailable: false,
        show(build) {
          state.preview = build;
        },
        save() {
          assert.fail('A preview cannot save by itself.');
        },
      };
      const rules: RuleState = {
        rules: [],
        disabled: [],
        paused: false,
        show(preview) {
          rules.preview = preview;
        },
        commit(updated) {
          rules.rules = updated;
          rules.preview = undefined;
        },
      };
      state.ruleCall = createRuleTools(
        () => rules,
        async (source, text) => {
          const output = engine({ source, text });
          if ('error' in output) throw Error(output.error);
          return output.matches;
        },
        async (previous, next) => changeRules(rules.rules!, previous, next)
      );
      const tools = createEditorTools({
        current: () => state,
        original: async () => ({
          'Page.tsx': 'export default () => null',
          'page.css': color,
        }),
        compile: async (source) => ({ js: '', css: source['page.css']! }),
      });
      let onReady!: () => void;
      let onConnected!: () => void;
      const ready = new Promise<void>((resolve) => {
        onReady = resolve;
      });
      const connected = new Promise<void>((resolve) => {
        onConnected = resolve;
      });
      const running = relay(
        owner.signal,
        tools,
        (status) => {
          if (status === 'waiting') onReady();
          else onConnected();
        },
        { desktop: 'chatgpt', channel }
      ).catch((e) => {
        if (!owner.signal.aborted) throw e;
      });
      await ready;
      const pairing = invitation(channel);
      const call = await attachDesktop(pairing, agent.signal);
      await connected;
      await assert.rejects(attachDesktop(pairing, agent.signal));
      const read = () => call('read_editor_source', { file: 'page.css' });
      const close = async () => {
        const index = endings.length;
        owner.abort();
        await running;
        assert.equal(endings.length, index + 1);
        assert.equal((await endings[index]!).status, 200);
        assert.ok('error' in (await read()));
      };
      return { call, read, close, state, rules };
    }

    const first = await pair('black');
    const second = await pair('gray');
    const requested = {
      id: 'repeated-word',
      name: 'Repeated words',
      description: 'Remove the duplicate.',
      color: '#e77080',
      source: String.raw`function* detect(text: string){
        for (const m of text.matchAll(/\b(\w+) +\1\b/gi))
          yield {start:m.index!,end:m.index!+m[0].length}
      }`,
    };
    const response = await first.call('create_rule', {
      ...requested,
      sample: '😀 The the end.',
    });
    const previewId = first.rules.preview?.id;
    assert.ok(previewId);
    assert.deepEqual(response, {
      previewId,
      rule: requested.id,
      saved: false,
      matches: [{ start: 3, end: 10 }],
    });
    assert.deepEqual(first.rules.rules, []);
    assert.deepEqual(await second.call('list_rules', {}), {
      rules: [],
      preview: null,
    });
    assert.deepEqual(await first.call('save_rule', { previewId }), {
      saved: requested.id,
    });
    assert.equal(first.rules.preview, undefined);
    assert.deepEqual(first.rules.rules, [requested]);
    assert.deepEqual(await first.call('read_rule', { id: requested.id }), {
      saved: requested,
      draft: null,
    });
    assert.deepEqual(await second.call('list_rules', {}), {
      rules: [],
      preview: null,
    });
    for (const [tab, from, to] of [
      [first, 'black', 'blue'],
      [second, 'gray', 'teal'],
    ] as const) {
      assert.deepEqual(await tab.read(), {
        file: 'page.css',
        line: 1,
        text: from,
      });
      assert.ok(
        'error' in
          (await tab.call('read_editor_source', { file: '../private.ts' }))
      );
      const result = await tab.call('preview_editor_changes', {
        reply: 'Adjust the color',
        edits: [{ file: 'page.css', find: from, content: to }],
      });
      assert.ok(tab.state.preview?.id);
      assert.deepEqual(result, {
        preview: tab.state.preview.id,
        files: ['page.css'],
        saved: false,
      });
      assert.equal(tab.state.preview.css, to);
      assert.deepEqual(await tab.read(), {
        file: 'page.css',
        line: 1,
        text: to,
      });
      await tab.close();
    }
  }
);

test('localhost and 127.0.0.1 can pair independently without crossing browser origins', async () => {
  const bridge = createToolBridge();
  const local = 'http://localhost:3010';
  const pairing = { desktop: 'chatgpt' as const, channel: crypto.randomUUID() };
  const launch = desktopLink(local, '{url}', pairing.channel);
  assert.deepEqual(readPairing(new URL(launch.prompt)), pairing);
  const post = (site: string, action: string, args: object) =>
    bridge.manage(
      new Request(site + '/auth/tools', {
        method: 'POST',
        headers: {
          origin: site,
          host: new URL(site).host,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ action, ...args }),
      })
    );
  const granted = await post(local, 'share', pairing);
  assert.ok(granted.ok);
  const owner = await granted.json();
  assert.equal((await post(origin, 'attach', pairing)).status, 410);
  assert.equal((await post(origin, 'end', owner)).status, 410);
  assert.ok((await post(local, 'attach', pairing)).ok);
  assert.ok((await post(local, 'end', owner)).ok);
});
