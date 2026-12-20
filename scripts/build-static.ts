import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app } from '../src/app.ts';
import { PAGE_IDS } from '../src/mock.ts';

const DIST_DIR = join(process.cwd(), 'dist');
const PUBLIC_DIR = join(process.cwd(), 'public');

async function fetchText(path: string): Promise<string> {
  const res = await app.request(path);
  if (!res.ok) {
    throw new Error(`Failed to render ${path}: ${res.status} ${res.statusText}`);
  }
  return res.text();
}

async function main(): Promise<void> {
  await rm(DIST_DIR, { recursive: true, force: true });
  await mkdir(join(DIST_DIR, 'status'), { recursive: true });
  await mkdir(join(DIST_DIR, 'status-page'), { recursive: true });
  await mkdir(join(DIST_DIR, 'api', 'status-page', 'heartbeat'), { recursive: true });
  await cp(PUBLIC_DIR, DIST_DIR, { recursive: true });
  await writeFile(join(DIST_DIR, '.nojekyll'), '', 'utf8');

  await writeFile(join(DIST_DIR, 'index.html'), await fetchText('/'), 'utf8');
  await writeFile(join(DIST_DIR, 'status', 'index.html'), await fetchText('/status'), 'utf8');
  await writeFile(
    join(DIST_DIR, 'status-page', 'index.html'),
    await fetchText('/status-page'),
    'utf8'
  );
  await writeFile(join(DIST_DIR, 'api', 'health'), await fetchText('/api/health'), 'utf8');

  for (const pageId of PAGE_IDS) {
    const statusDir = join(DIST_DIR, 'status', pageId);
    const apiPageDir = join(DIST_DIR, 'api', 'status-page', pageId);
    await mkdir(statusDir, { recursive: true });
    await mkdir(apiPageDir, { recursive: true });

    await writeFile(join(statusDir, 'index.html'), await fetchText(`/status/${pageId}`), 'utf8');
    await writeFile(join(statusDir, 'rss'), await fetchText(`/status/${pageId}/rss`), 'utf8');

    await writeFile(
      join(apiPageDir, 'index.json'),
      await fetchText(`/api/status-page/${pageId}`),
      'utf8'
    );
    await writeFile(
      join(apiPageDir, 'manifest.json'),
      await fetchText(`/api/status-page/${pageId}/manifest.json`),
      'utf8'
    );
    await writeFile(
      join(apiPageDir, 'incident-history'),
      await fetchText(`/api/status-page/${pageId}/incident-history`),
      'utf8'
    );
    await writeFile(
      join(apiPageDir, 'badge'),
      await fetchText(`/api/status-page/${pageId}/badge`),
      'utf8'
    );

    await writeFile(
      join(DIST_DIR, 'api', 'status-page', 'heartbeat', pageId),
      await fetchText(`/api/status-page/heartbeat/${pageId}`),
      'utf8'
    );
  }

  console.log(`Built static GitHub Pages output for ${PAGE_IDS.length} pages in dist/`);
}

await main();
