/**
 * Local-only Node (>=20) dev server wrapping the Cloudflare Worker identically.
 * Binds to 127.0.0.1 by default and overwrites cf-connecting-ip with req.socket.remoteAddress
 * so spoofed forwarded headers cannot bypass rate limiting locally.
 * Note: For public production hosting, deploy to Cloudflare Workers (which provides edge egress isolation).
 */

import http from 'node:http';
import { Readable } from 'node:stream';
import worker from './worker.js';

const PORT = Number(process.env.PORT || 8788);
const HOST = process.env.HOST || '127.0.0.1';

const server = http.createServer(async (req, res) => {
  try {
    const reqPath = req.url || '/';
    if (!reqPath.startsWith('/') || reqPath.startsWith('//')) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Bad request path' }));
      return;
    }
    const fullUrl = `http://${HOST}:${PORT}${reqPath}`;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      const lower = k.toLowerCase();
      if (lower === 'cf-connecting-ip' || lower === 'x-forwarded-for') continue;
      if (Array.isArray(v)) headers.set(k, v.join(', '));
      else if (typeof v === 'string') headers.set(k, v);
    }
    headers.set('cf-connecting-ip', req.socket?.remoteAddress || '127.0.0.1');

    const request = new Request(fullUrl, {
      method: req.method,
      headers,
    });

    const response = await worker.fetch(request, process.env);
    res.statusCode = response.status;
    for (const [k, v] of response.headers.entries()) {
      res.setHeader(k, v);
    }
    if (response.body) {
      Readable.fromWeb(response.body).pipe(res);
    } else {
      res.end();
    }
  } catch (err) {
    console.error('Local dev-server error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: false, error: 'Internal server error' }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`AEO X-Ray running locally at http://${HOST}:${PORT}`);
});
