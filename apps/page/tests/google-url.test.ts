import assert from 'node:assert/strict';
import test from 'node:test';
import { googleFile, googleUrl } from '../src/library/googleUrl.ts';

const id = '1abc_2-XYZ';
const doc = 'https://docs.google.com/document/d/' + id;
const url = doc + '/edit';

test('Docs URLs normalize to an editable address without account or sharing hints', () => {
  for (const input of [
    doc,
    doc + '/',
    doc + '/view?usp=sharing',
    doc + '/preview#heading=h.abc',
    url.slice('https://'.length),
    url.replace('/d/', '/u/0/d/'),
    '  ' + url.replace('docs.google.com', 'DOCS.GOOGLE.COM') + '?authuser=1\n',
  ])
    assert.deepEqual(googleFile(input), { url, id }, input);
  assert.equal(googleUrl(id, ''), url);
});

test('Docs tab IDs round trip without forwarding unrelated query parameters', () => {
  for (const tab of ['t.0', 't.X78-f_25', 'main']) {
    const link = googleUrl(id, tab);
    assert.equal(link, url + '?tab=' + tab);
    const shared = url + '?usp=sharing&tab=' + tab + '&authuser=2#heading=h.1';
    assert.deepEqual(googleFile(shared), { id, tab, url: link });
    assert.deepEqual(googleFile(link), googleFile(shared));
  }
  assert.equal(googleFile(url + '?tab=t%2E0')?.tab, 't.0');
});

test('other hosts, document actions, malformed paths and ambiguous tabs are rejected', () => {
  for (const input of [
    'See ' + url,
    url + '\n' + url,
    url.replace('https:', 'http:'),
    url.replace('docs.google.com', 'docs.google.com.evil.test'),
    url.replace('docs.google.com', 'docs.google.com:443'),
    url.replace('docs.google.com', 'user@docs.google.com'),
    url.replace('docs.google.com', 'docs.google.com@elsewhere.test'),
    url.replace('document', 'spreadsheets'),
    url.replace('/d/', '/u/name/d/'),
    url.replace(id, 'e/published') + '/pub',
    url.replace(id, '../d/abc'),
    url.replace(id, 'a%2Fb'),
    url.replace(id, 'a\\b'),
    url.replace(id, ''),
    'https://docs.google.com/document/d/e/identifier/pub',
    doc + '/copy',
    doc + '/export?format=txt',
    doc + '/edit/more',
    url + '?tab=',
    url + '?tab=t.0&tab=t.1',
    url + '?tab=..',
    url + '?tab=%0A',
    url + '?tab=t.0%2Ffoo',
    url + '?tab=%ff',
  ])
    assert.equal(googleFile(input), undefined, input);
});
