import { makeSessionCookie, clearSessionCookie, verifyAdminRequest, constantTimePasswordCheck } from '../src/server-auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'GET') {
    return res.status(200).json({ authenticated: verifyAdminRequest(req) });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const { action, password } = req.body || {};
  if (action === 'logout') {
    res.setHeader('Set-Cookie', clearSessionCookie());
    return res.status(200).json({ ok: true });
  }
  if (action !== 'login') return res.status(400).json({ error: 'Unknown action.' });

  const expectedPassword = process.env.ADMIN_PASSWORD;
  const sessionSecret = process.env.SESSION_SECRET;
  if (!expectedPassword || !sessionSecret) {
    return res.status(503).json({ error: 'Admin authentication is not configured. Add ADMIN_PASSWORD and SESSION_SECRET in Vercel.' });
  }
  if (typeof password !== 'string' || password.length > 256 || !constantTimePasswordCheck(password, expectedPassword)) {
    return res.status(401).json({ error: 'Incorrect admin password.' });
  }

  res.setHeader('Set-Cookie', makeSessionCookie(sessionSecret));
  return res.status(200).json({ ok: true, authenticated: true });
}
