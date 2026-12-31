const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { tnef } = require('./tnef-builder');

// Just enough of Mailspring for the plugin to load and work outside the app.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'winmail-reader-'));
const registered = { components: [], extensions: [] };
class File {
  constructor(data) {
    Object.assign(this, data);
  }
  displayName() {
    return this.filename;
  }
}
const pathForFile = (f) => path.join(root, 'files', f.id.slice(0, 2), f.id.slice(2, 4), f.id, f.filename);
const mocks = {
  'mailspring-exports': {
    React: require('react'),
    Actions: {},
    AttachmentStore: { pathForFile, resolvePathForFile: async (f) => pathForFile(f) },
    ComponentRegistry: {
      register: (c, o) => registered.components.push([c, o.role]),
      unregister: (c) => (registered.components = registered.components.filter(([x]) => x !== c)),
    },
    ExtensionRegistry: {
      MessageView: {
        register: (e) => registered.extensions.push(e),
        unregister: (e) => (registered.extensions = registered.extensions.filter((x) => x !== e)),
      },
    },
    MessageViewExtension: class {},
    File,
    Utils: {},
    getCurrentLocale: () => 'fr',
  },
  'mailspring-component-kit': {},
};
const load = Module._load;
Module._load = (name, ...rest) => mocks[name] || load(name, ...rest);
global.AppEnv = { isMainWindow: () => false, getConfigDirPath: () => root };

const main = require('../lib/main');
const { cleanUp, extractionFor, isWinmail, shortenName } = require('../lib/extraction');

function winmail(id, bytes) {
  const file = new File({ id, accountId: 'a', messageId: 'm', filename: 'winmail.dat', contentType: 'application/ms-tnef' });
  fs.mkdirSync(path.dirname(pathForFile(file)), { recursive: true });
  fs.writeFileSync(pathForFile(file), bytes);
  return file;
}

test.after(() => fs.rmSync(root, { recursive: true }));

test('activates, hides winmail.dat only, deactivates cleanly', () => {
  main.activate();
  assert.deepStrictEqual(registered.components.map(([, role]) => role), ['MessageFooterStatus']);
  const files = [{ filename: 'winmail.dat' }, { filename: 'report.pdf' }];
  const filter = registered.extensions[0].filterMessageFiles;
  assert.deepStrictEqual(filter({ message: {}, files }), [files[1]]);
  assert.deepStrictEqual(filter({ message: { draft: true }, files }), files);
  main.deactivate();
  assert.deepStrictEqual(registered, { components: [], extensions: [] });
});

test('recognizes winmail.dat', () => {
  const yes = [
    { filename: 'winmail.dat' }, { filename: 'WINMAIL.DAT' }, { filename: 'winmail (2).dat' }, { filename: 'win.dat' },
    { filename: 'ATT00001.dat', contentType: 'application/ms-tnef' },
    { filename: '', contentType: 'application/vnd.ms-tnef; name=x' },
  ];
  const no = [{ filename: 'data.dat' }, { filename: 'mywinmail.dat' }, { filename: 'winmail.dat.pdf' }, {}];
  for (const f of yes) assert.ok(isWinmail(f), JSON.stringify(f));
  for (const f of no) assert.ok(!isWinmail(f), JSON.stringify(f));
});

test('extracted files are written where Mailspring looks for them', async () => {
  const file = winmail('abcdef1', tnef({ attachments: [{ title: 'a.txt', data: Buffer.from('hello') }] }));
  const { files, meeting, calendarFile } = await extractionFor(file);
  assert.strictEqual(files.length, 1);
  assert.match(files[0].id, /^tnef-[0-9a-f]{20}-0$/);
  assert.strictEqual(fs.readFileSync(pathForFile(files[0]), 'utf8'), 'hello');
  assert.strictEqual(fs.readdirSync(path.dirname(pathForFile(files[0]))).length, 1, 'no partial file left');
  assert.strictEqual(meeting, null);
  assert.strictEqual(calendarFile, null);
  assert.strictEqual(extractionFor(file), extractionFor(file), 'done once');
});

test('a failure can be retried', async () => {
  const file = winmail('abcdef2', Buffer.from('not yet downloaded'));
  await assert.rejects(extractionFor(file), /Not a TNEF/);
  fs.writeFileSync(pathForFile(file), tnef());
  assert.deepStrictEqual((await extractionFor(file)).files, []);
});

test('old extracted files are deleted, and nothing else', async () => {
  const folder = path.join(root, 'files', 'tn', 'ef');
  const old = `tnef-${'0'.repeat(20)}-0`;
  const recent = `tnef-${'1'.repeat(20)}-0`;
  const foreign = 'tnefSomeSyncedId';
  for (const name of [old, recent, foreign]) {
    fs.mkdirSync(path.join(folder, name), { recursive: true });
    fs.writeFileSync(path.join(folder, name, 'f'), 'x');
  }
  const monthAgo = new Date(Date.now() - 30 * 86400000);
  fs.utimesSync(path.join(folder, old), monthAgo, monthAgo);
  fs.utimesSync(path.join(folder, foreign), monthAgo, monthAgo);
  await cleanUp();
  assert.ok(!fs.existsSync(path.join(folder, old)));
  assert.ok(fs.existsSync(path.join(folder, recent, 'f')));
  assert.ok(fs.existsSync(path.join(folder, foreign, 'f')));
});

test('very long names are shortened, with their extension', () => {
  const name = shortenName(`${'é'.repeat(300)}.pdf`);
  assert.ok(Buffer.byteLength(name) <= 180);
  assert.ok(name.endsWith('é.pdf'));
  assert.strictEqual(shortenName('a.pdf'), 'a.pdf');
});
