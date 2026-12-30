import assert from 'node:assert/strict';
import test from 'node:test';
import { modelContext, registerTools } from '../src/remix/webmcp.ts';
import { toolDefinitions } from '../src/remix/toolDefinitions.ts';

type ModelContext = Parameters<typeof registerTools>[0];
type SiteTool = Parameters<ModelContext['registerTool']>[0];

test('registers the same editor and rule tools on either WebMCP surface and closes them together', async () => {
  const registered: SiteTool[] = [];
  const context: ModelContext = {
    registerTool(tool) {
      registered.push(tool);
    },
  };
  const doc = {} as Document;
  const nav = {} as Navigator;
  assert.equal(modelContext(doc, nav), undefined);
  assert.equal(
    modelContext(doc, Object.assign(nav, { modelContext: context })),
    context
  );
  const first = { ...context };
  assert.equal(
    modelContext(Object.assign(doc, { modelContext: first }), nav),
    first
  );
  const cleanup = registerTools(
    context,
    async (name, args) => ({ name, args }),
    () => assert.fail()
  );
  assert.deepEqual(
    registered.map(({ name }) => name),
    toolDefinitions.map(({ name }) => name)
  );
  assert.ok(registered.some((tool) => tool.name === 'create_rule'));
  const read = registered.find((tool) => tool.name === 'read_editor_source')!;
  const args = { file: 'grading/analyze.ts' };
  assert.deepEqual(await read.execute(args), { name: read.name, args });
  assert.ok(read.annotations.readOnlyHint);
  assert.deepEqual(
    registered
      .filter((t) => t.annotations.consequentialHint)
      .map((t) => t.name),
    ['save_editor_preview', 'undo_editor_change', 'save_rule', 'delete_rule']
  );
  cleanup();
  assert.ok('error' in (await read.execute(args)));
});

test('registration errors do not leave active partial tools', async () => {
  let failed = false;
  const tools: SiteTool[] = [];
  registerTools(
    {
      registerTool(tool) {
        if (tools.length === 1) throw Error('not supported');
        tools.push(tool);
      },
    },
    async () => assert.fail(),
    () => {
      failed = true;
    }
  );
  assert.ok(failed);
  assert.ok('error' in (await tools[0]!.execute({})));
});
