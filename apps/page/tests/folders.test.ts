import assert from 'node:assert/strict';
import test from 'node:test';
import {
  folderNameIssue,
  moveToFolder,
  parentFolder,
  readFolders,
  renameFolder,
  validFolderName,
} from '../src/library/folders.ts';

const docs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
const folders = [
  { path: 'Notes', files: ['a'] },
  { path: 'Notes/Ideas', files: ['b'] },
  { path: 'Notes 2', files: [] },
];

test('folder names are individual segments below an implicit root', () => {
  assert.equal(folderNameIssue(' '), 'empty');
  assert.equal(folderNameIssue('Notes/Ideas'), 'slash');
  assert.equal(folderNameIssue('..'), 'reserved');
  assert.equal(folderNameIssue('a\nb'), 'invalid');
  for (const name of ['', ' ', ' a', 'a ', 'a/b', '.', '..', 'a\nb'])
    assert.equal(validFolderName(name), false, name);
  assert.equal(validFolderName('Café notes'), true);
  assert.equal(parentFolder('Notes/Ideas'), 'Notes');
  assert.equal(parentFolder('Notes'), '');
  assert.equal(parentFolder(''), '');
});

test('invalid preferences cannot hide files or assign a file twice', () => {
  for (const value of [null, 'Notes', {}, [null, false, {}, 1]])
    assert.deepEqual(readFolders(value, docs), []);
  const saved = [
    { path: '', files: ['a'] },
    { path: 'Missing/Sub', files: ['a'] },
    { path: 'Missing/Sub/Child', files: ['a'] },
    { path: '/Bad', files: ['a'] },
    { path: 'Notes/ ', files: ['a'] },
    { path: 'Bad', files: 'a' },
    { path: 'Notes', files: ['deleted', 'a', null, 1, 'a'] },
    { path: 'Notes', files: ['c'] },
    { path: 'Notes/Ideas', files: ['a', 'b'] },
    { path: 'Notes 2', files: [] },
  ];
  assert.deepEqual(readFolders(saved, docs), folders);
});

test('moving a file changes only its membership and supports returning to root', () => {
  const moved = moveToFolder(folders, 'a', 'Notes/Ideas');
  assert.deepEqual(
    moved.map((folder) => folder.files),
    [[], ['b', 'a'], []]
  );
  assert.deepEqual(moveToFolder(moved, 'a', 'Notes/Ideas'), moved);
  assert.deepEqual(moveToFolder(moved, 'a', 'Missing'), moved);
  const root = moveToFolder(moved, 'a', '');
  assert.deepEqual(
    root.map((folder) => folder.files),
    [[], ['b'], []]
  );
  assert.deepEqual(moveToFolder(root, 'a', 'Notes'), folders);
  assert.deepEqual(folders[0]?.files, ['a']);
});

test('renaming or moving a folder keeps its subtree and similarly named siblings intact', () => {
  const moved = renameFolder(folders, 'Notes', 'Notes 2/Archive');
  assert.deepEqual(moved, [
    { path: 'Notes 2/Archive', files: ['a'] },
    { path: 'Notes 2/Archive/Ideas', files: ['b'] },
    { path: 'Notes 2', files: [] },
  ]);
  assert.deepEqual(readFolders(moved, docs), moved);
  assert.deepEqual(renameFolder(moved, 'Notes 2/Archive', 'Notes'), folders);
});

test('folder names cannot collide or create cycles or orphans', () => {
  for (const next of ['', 'Notes 2', 'Notes/Ideas/Sub', 'Missing/Sub', ' Bad'])
    assert.deepEqual(renameFolder(folders, 'Notes', next), folders);
  assert.deepEqual(renameFolder(folders, 'Missing', 'Other'), folders);
});
