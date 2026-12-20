import { join } from 'node:path';
import { app } from '../src/app.ts';

const port = Number(process.env.PORT ?? 3882);
const iconPath = join(process.cwd(), 'public', 'icon.svg');

const server = Bun.serve({
  port,
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/icon.svg') {
      return new Response(Bun.file(iconPath), {
        headers: { 'Content-Type': 'image/svg+xml' },
      });
    }
    return app.fetch(req);
  },
});

console.log(`kuma-mieru-mock listening on http://localhost:${server.port}`);
