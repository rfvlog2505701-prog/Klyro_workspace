import { verifyAdminRequest } from '../src/server-auth.js';

export const config = {
  api: { bodyParser: false, responseLimit: false }
};

const UPLOAD_URL = 'https://droplink-v2.onrender.com/api/upload/file';
const HEALTH_URL = 'https://droplink-v2.onrender.com/health';
const MAX_FILE_BYTES = 4 * 1024 * 1024;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET' && req.query?.health === '1') {
    try {
      const upstream = await fetch(HEALTH_URL, { headers: { accept: 'application/json' } });
      const text = await upstream.text();
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json; charset=utf-8');
      return res.status(upstream.status).send(text);
    } catch {
      return res.status(502).json({ error: 'Could not reach DropLink health endpoint.' });
    }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  if (!verifyAdminRequest(req)) return res.status(401).json({ error: 'Admin login required.' });

  const apiKey = process.env.DROPLINK_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'DropLink is not configured. Add DROPLINK_API_KEY in Vercel.' });

  const contentLength = Number(req.headers['content-length'] || 0);
  if (contentLength > MAX_FILE_BYTES + 96 * 1024) {
    return res.status(413).json({ error: 'File is too large for this Vercel upload route. The current limit is about 4 MB.' });
  }
  const contentType = req.headers['content-type'];
  if (!contentType || !contentType.toLowerCase().startsWith('multipart/form-data;')) {
    return res.status(400).json({ error: 'Expected multipart/form-data with a file field.' });
  }

  try {
    const upstream = await fetch(UPLOAD_URL, {
      method: 'POST',
      headers: {
        'X-API-Key': apiKey,
        'Content-Type': contentType,
        'Accept': 'application/json'
      },
      body: req,
      duplex: 'half',
      signal: AbortSignal.timeout(240000)
    });
    const responseText = await upstream.text();
    let payload;
    try { payload = JSON.parse(responseText); }
    catch { payload = { message: responseText || 'Upload service returned an empty response.' }; }
    return res.status(upstream.status).json(payload);
  } catch (error) {
    const message = error?.name === 'TimeoutError' ? 'Upload timed out. Try a smaller file or use a streaming backend.' : 'Could not connect to the DropLink upload service.';
    return res.status(502).json({ error: message });
  }
}
