import type { PreloadData } from './types.ts';

const REPO_URL = 'https://github.com/Alice39s/kuma-mieru-mock';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function serializePreloadJson(preload: PreloadData): string {
  return JSON.stringify(preload).replaceAll('<', '\\u003c');
}

/**
 * Minimal status page HTML embedding Uptime Kuma 2.5.13 metadata and preloadData:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L160-L212
 */
export function renderStatusPageHtml(preload: PreloadData, basePath = ''): string {
  const description = preload.config.description.slice(0, 155);
  const manifestHref = `${basePath}/api/status-page/${preload.config.slug}/manifest.json`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(preload.config.title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta property="og:title" content="${escapeHtml(preload.config.title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:type" content="website" />
  <link rel="icon" type="image/svg+xml" href="${escapeHtml(`${basePath}/icon.svg`)}" />
  <link rel="manifest" href="${escapeHtml(manifestHref)}" />
  <script id="preload-data" data-json="{}">window.preloadData = ${serializePreloadJson(preload)};</script>
</head>
<body>
  <p>Mock status data for Kuma Mieru. Source: <a href="${REPO_URL}">${REPO_URL}</a></p>
</body>
</html>
`;
}

export function renderIndexHtml(pageIds: readonly string[], basePath = ''): string {
  const links = pageIds
    .map(
      id =>
        `<li><a href="${escapeHtml(`${basePath}/status/${id}`)}">/status/${escapeHtml(id)}</a></li>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>kuma-mieru-mock</title>
  <link rel="icon" type="image/svg+xml" href="${escapeHtml(`${basePath}/icon.svg`)}" />
</head>
<body>
  <p>Mock Uptime Kuma upstream for Kuma Mieru. Source: <a href="${REPO_URL}">${REPO_URL}</a></p>
  <ul>
    ${links}
  </ul>
</body>
</html>
`;
}
