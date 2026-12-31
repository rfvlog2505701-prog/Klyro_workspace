import crypto from 'node:crypto';

const COOKIE_NAME = 'klyro_admin';
const SESSION_SECONDS = 12 * 60 * 60;

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function signature(expires, secret) {
  return crypto.createHmac('sha256', secret).update(String(expires)).digest('base64url');
}

export function makeSessionCookie(secret) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const value = `${expires}.${signature(expires, secret)}`;
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_SECONDS}`;
}

export function clearSessionCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function verifyAdminRequest(req) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) return false;
  const cookies = String(req.headers.cookie || '').split(';').map((part) => part.trim());
  const cookie = cookies.find((part) => part.startsWith(`${COOKIE_NAME}=`));
  if (!cookie) return false;
  const value = cookie.slice(COOKIE_NAME.length + 1);
  const [expiresText, suppliedSignature] = value.split('.');
  const expires = Number(expiresText);
  if (!Number.isInteger(expires) || expires <= Math.floor(Date.now() / 1000) || !suppliedSignature) return false;
  return safeEqual(suppliedSignature, signature(expires, secret));
}

export function constantTimePasswordCheck(candidate, expected) {
  if (!candidate || !expected) return false;
  return safeEqual(candidate, expected);
}
