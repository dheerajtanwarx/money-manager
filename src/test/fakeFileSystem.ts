/** In-memory stand-in for expo-file-system (File / Directory / Paths) for Jest. */
const files = new Map<string, string>(); // uri -> content (utf8 text, or base64 marked with "b64:")
const dirs = new Set<string>();

const join = (...parts: (string | { uri: string })[]) => {
  const raw = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
  const [scheme, rest = ''] = raw.split('://');
  return `${scheme}://${rest.replace(/^\/+/, '/').replace(/(.)\/{2,}/g, '$1/').replace(/\/$/, '')}`;
};

export class File {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) { this.uri = join(...parts); }
  get name() { return this.uri.split('/').pop()!; }
  get exists() { return files.has(this.uri); }
  create() { files.set(this.uri, ''); }
  delete() { files.delete(this.uri); }
  async write(content: string, opts?: { encoding?: string }) { files.set(this.uri, opts?.encoding === 'base64' ? `b64:${content}` : content); }
  async text() { return files.get(this.uri) ?? ''; }
  async base64() { const v = files.get(this.uri) ?? ''; return v.startsWith('b64:') ? v.slice(4) : Buffer.from(v).toString('base64'); }
}

export class Directory {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) { this.uri = join(...parts); }
  get exists() { return dirs.has(this.uri); }
  create() { dirs.add(this.uri); }
  createFile(name: string) { const f = new File(this.uri, name); f.create(); return f; }
  list() { return [...files.keys()].filter((k) => k.startsWith(this.uri + '/') && !k.slice(this.uri.length + 1).includes('/')).map((k) => new File(k)); }
  static pickDirectoryAsync = jest.fn(async () => { const d = new Directory('content://tree/primary%3ADownload%2FMM'); d.create(); return d; });
}

export const Paths = { document: { uri: 'file:///app/files' }, cache: { uri: 'file:///app/cache' } };

export const fakeFs = {
  files, dirs,
  reset() { files.clear(); dirs.clear(); },
  /** Simulate a new phone: same folders, but the app's own files are gone. */
  wipeApp() { for (const k of [...files.keys()]) if (k.startsWith('file:///app/')) files.delete(k); },
};
