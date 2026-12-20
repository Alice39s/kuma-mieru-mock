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

export function renderStatusPageHtml(preload: PreloadData, basePath = ''): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(preload.config.title)}</title>
  <link rel="icon" type="image/svg+xml" href="${escapeHtml(`${basePath}/icon.svg`)}" />
</head>
<body>
  <p>Mock status data for Kuma Mieru. Source: <a href="${REPO_URL}">${REPO_URL}</a></p>
  <script id="preload-data" type="application/json">${serializePreloadJson(preload)}</script>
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
