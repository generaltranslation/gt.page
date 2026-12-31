import assert from 'node:assert/strict';

// These functions are served as scripts to exercise both SDK loaders.
function signIn({ blockSignIn, closeSignIn }) {
  const activations = [];
  window.google = {
    activations,
    accounts: {
      oauth2: {
        initTokenClient({ client_id, scope, callback, error_callback }) {
          if (
            client_id !== 'test-client' ||
            scope !== 'https://www.googleapis.com/auth/drive.file'
          )
            throw new Error('Unexpected OAuth configuration');
          return {
            requestAccessToken() {
              activations.push(navigator.userActivation.isActive);
              if (blockSignIn && activations.length === 1)
                return error_callback({ type: 'popup_failed_to_open' });
              if (closeSignIn) return error_callback({ type: 'popup_closed' });
              callback({ access_token: 'test-token', expires_in: 3600 });
            },
          };
        },
        hasGrantedAllScopes: () => true,
      },
    },
  };
}

function picker({ cancelPicker }) {
  window.gapi = {
    load(_name, { callback }) {
      callback();
    },
  };
  window.google ??= {};
  window.google.picker = {
    Action: { PICKED: 'picked', CANCEL: 'cancel' },
    DocsView: class {
      setMimeTypes() {
        return this;
      }
    },
    PickerBuilder: class {
      addView() {
        return this;
      }
      setOAuthToken(token) {
        if (token !== 'test-token') throw new Error('Missing OAuth token');
        return this;
      }
      setDeveloperKey() {
        return this;
      }
      setAppId() {
        return this;
      }
      setCallback(callback) {
        this.choose = callback;
        return this;
      }
      build() {
        return this;
      }
      dispose() {}
      setVisible() {
        if (cancelPicker) return this.choose({ action: 'cancel' });
        this.choose({
          action: 'picked',
          docs: [
            { id: 'picked', mimeType: 'application/vnd.google-apps.document' },
          ],
        });
      }
    },
  };
}

export async function mockGoogle(page, options = {}) {
  const files = {
    picked: { name: 'Existing file', text: 'Chosen in Picker', version: 1 },
  };
  await page.route('https://**/*', async (route) => {
    const request = route.request();
    const { origin, pathname } = new URL(request.url());
    const script = (fn) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: '(' + fn.toString() + ')(' + JSON.stringify(options) + ')',
      });
    if (origin === 'https://accounts.google.com') return script(signIn);
    if (origin === 'https://apis.google.com') return script(picker);
    assert.equal(request.headers().authorization, 'Bearer test-token');
    const json = (value) =>
      route.fulfill({
        json: value,
        headers: { 'access-control-allow-origin': '*' },
      });
    const method = request.method();
    if (origin === 'https://www.googleapis.com') {
      if (pathname === '/drive/v3/files')
        return json({
          files: Object.entries(files).map(([id, file]) => ({
            id,
            name: file.name,
          })),
        });
      const id = pathname.split('/')[4];
      const file = files[id];
      if (pathname.endsWith('/comments')) return json({ comments: [] });
      if (method === 'PATCH') {
        file.name = request.postDataJSON().name;
        file.version++;
        return json({ id });
      }
      return json({
        mimeType: 'application/vnd.google-apps.document',
        version: String(file.version),
        capabilities: {
          canEdit: true,
          canModifyContent: true,
          canDownload: true,
          canRename: true,
          canCopy: file.canCopy ?? true,
          canComment: true,
        },
      });
    }
    assert.equal(origin, 'https://docs.googleapis.com');
    if (method === 'POST' && pathname === '/v1/documents') {
      assert.equal(files.created, undefined);
      files.created = {
        name: request.postDataJSON().title,
        text: '',
        version: 1,
      };
      return json({ documentId: 'created' });
    }
    const id = pathname.split('/')[3].split(':')[0];
    const file = files[id];
    const revisionId = 'r' + file.version;
    if (method === 'POST') {
      const { requests, writeControl } = request.postDataJSON();
      assert.equal(
        writeControl.targetRevisionId ?? writeControl.requiredRevisionId,
        revisionId
      );
      file.text = requests.find((r) => r.insertText).insertText.text;
      file.version++;
      return json({
        documentId: id,
        writeControl: { requiredRevisionId: 'r' + file.version },
      });
    }
    const paragraph = {
      elements: [{ textRun: { content: file.text + '\n' } }],
    };
    const body = {
      content: [{ startIndex: 1, endIndex: file.text.length + 2, paragraph }],
    };
    return json({
      documentId: id,
      title: file.name,
      revisionId,
      commentsViewMode: 'COMMENTS_VIEW_MODE_INCLUDED',
      tabs: [{ tabProperties: { tabId: 't.1' }, documentTab: { body } }],
    });
  });
  return files;
}
