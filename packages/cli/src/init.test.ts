import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runInit } from './init.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'lockerstack-init-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('runInit', () => {
  it('writes a package.json, server.ts, a static page, and a .env.example', async () => {
    const result = await runInit({ dir });
    expect(result.filesWritten.length).toBeGreaterThan(0);
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    expect(pkg.dependencies['@lockerstack/server']).toBeTruthy();
    const serverSrc = await readFile(join(dir, 'server.ts'), 'utf8');
    expect(serverSrc).toContain('createLockerStackServer');
    const env = await readFile(join(dir, '.env.example'), 'utf8');
    expect(env).toContain('SIMULATOR_URL');
  });

  it('refuses to overwrite an existing file without --force', async () => {
    await writeFile(join(dir, 'package.json'), '{"already":"here"}');
    await expect(runInit({ dir })).rejects.toThrow();
    const content = await readFile(join(dir, 'package.json'), 'utf8');
    expect(content).toBe('{"already":"here"}');
  });

  it('overwrites when force is true', async () => {
    await writeFile(join(dir, 'package.json'), '{"already":"here"}');
    await runInit({ dir, force: true });
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    expect(pkg.dependencies['@lockerstack/server']).toBeTruthy();
  });

  it('does not write any file when a later file in the list already exists', async () => {
    await writeFile(join(dir, 'README.md'), 'already here');
    await expect(runInit({ dir })).rejects.toThrow();
    await expect(readFile(join(dir, 'package.json'), 'utf8')).rejects.toThrow();
    await expect(readFile(join(dir, 'server.ts'), 'utf8')).rejects.toThrow();
  });

  it('scaffolds a server that handles errors instead of leaking a bare 500', async () => {
    await runInit({ dir });
    const serverSrc = await readFile(join(dir, 'server.ts'), 'utf8');
    expect(serverSrc).toContain('onError');
  });

  it('scaffolds a page that handles a failed fetch instead of leaving an unhandled rejection', async () => {
    await runInit({ dir });
    const html = await readFile(join(dir, 'index.html'), 'utf8');
    expect(html).toContain('.catch');
  });

  it('scaffolds a start script that loads .env', async () => {
    await runInit({ dir });
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    expect(pkg.scripts.start).toContain('--env-file');
  });

  it('scaffolds a README that mentions the @lockerstack/* packages are not yet published', async () => {
    await runInit({ dir });
    const readme = await readFile(join(dir, 'README.md'), 'utf8');
    expect(readme.toLowerCase()).toContain('not yet published');
  });
});
