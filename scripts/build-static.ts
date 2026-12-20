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
  await mkdir(join(DIST_DIR, 'api', 'status-page', 'heartbeat'), { recursive: true });
  await cp(PUBLIC_DIR, DIST_DIR, { recursive: true });
  await writeFile(join(DIST_DIR, '.nojekyll'), '', 'utf8');

  const indexHtml = await fetchText('/');
  await writeFile(join(DIST_DIR, 'index.html'), indexHtml, 'utf8');

  const healthJson = await fetchText('/api/health');
  await writeFile(join(DIST_DIR, 'api', 'health'), healthJson, 'utf8');

  for (const pageId of PAGE_IDS) {
    const html = await fetchText(`/status/${pageId}`);
    const preloadJson = await fetchText(`/api/status-page/${pageId}`);
    const heartbeatJson = await fetchText(`/api/status-page/heartbeat/${pageId}`);

    await writeFile(join(DIST_DIR, 'status', pageId), html, 'utf8');
    await writeFile(join(DIST_DIR, 'api', 'status-page', pageId), preloadJson, 'utf8');
    await writeFile(
      join(DIST_DIR, 'api', 'status-page', 'heartbeat', pageId),
      heartbeatJson,
      'utf8'
    );
  }

  console.log(`Built static GitHub Pages output for ${PAGE_IDS.length} pages in dist/`);
}

await main();
