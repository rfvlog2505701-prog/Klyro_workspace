
import dns from 'node:dns/promises';
import https from 'node:https';
import net from 'node:net';

const MAX_RESPONSE_BYTES = 512 * 1024;
const TIMEOUT_MS = 15000;

function isPrivateIPv4(address) {
  const parts = address.split('.').map(Number);

  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) return true;

  const [a, b] = parts;

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168)) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

function isPrivateIPv6(address) {
  const value = address.toLowerCase().split('%')[0];

  return (
    !value.startsWith('2') ||
    value.startsWith('2001:db8') ||
    value.startsWith('2001:10') ||
    value.startsWith('2001:20') ||
    value.startsWith('2002:') ||
    value.startsWith('3ffe:')
  );
}

function isPublicAddress(address) {
  const family = net.isIP(address);

  if (family === 4) return !isPrivateIPv4(address);
  if (family === 6) return !isPrivateIPv6(address);

  return false;
}

function json(res, status, payload) {
  res.status(status);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  return res.end(JSON.stringify(payload));
}

function requestPinned(url, address, family) {
  return new Promise((resolve, reject) => {
    const request = https.request(url, {
      method: 'GET',

      headers: {
        'User-Agent': 'Klyro-HTTP-Client/1.0',
        'Accept': '*/*'
      },

      lookup: (_hostname, options, callback) => {
        if (options && options.all) {
          callback(null, [{ address, family }]);
        } else {
          callback(null, address, family);
        }
      },

      timeout: TIMEOUT_MS

    }, (response) => {
      const chunks = [];
      let total = 0;

      response.on('data', (chunk) => {
        total += chunk.length;

        if (total > MAX_RESPONSE_BYTES) {
          request.destroy(
            new Error('Response is larger than the 512 KB limit.')
          );
          return;
        }

        chunks.push(chunk);
      });

      response.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        const headers = {};

        for (const key of [
          'content-type',
          'cache-control',
          'date',
          'server',
          'location'
        ]) {
          if (response.headers[key]) {
            headers[key] = String(response.headers[key]).slice(0, 500);
          }
        }

        resolve({
          status: response.statusCode || 0,
          statusText: response.statusMessage || '',
          contentType: String(response.headers['content-type'] || ''),
          headers,
          bytes: total,
          body
        });
      });

      response.on('error', reject);
    });

    request.on('timeout', () => {
      request.destroy(
        new Error('Request timed out after 15 seconds.')
      );
    });

    request.on('error', reject);
    request.end();
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return json(res, 405, {
      error: 'Method not allowed. Use POST.'
    });
  }

  try {
    const rawUrl =
      typeof req.body?.url === 'string'
        ? req.body.url.trim()
        : '';

    if (!rawUrl || rawUrl.length > 2048) {
      return json(res, 400, {
        error: 'Provide a valid URL (maximum 2048 characters).'
      });
    }

    let url;

    try {
      url = new URL(rawUrl);
    } catch {
      return json(res, 400, {
        error: 'The URL is invalid.'
      });
    }

    if (url.protocol !== 'https:') {
      return json(res, 400, {
        error: 'Only HTTPS URLs are supported.'
      });
    }

    if (url.username || url.password) {
      return json(res, 400, {
        error: 'URLs containing username or password are not allowed.'
      });
    }

    if (url.port && url.port !== '443') {
      return json(res, 400, {
        error: 'Only the standard HTTPS port 443 is supported.'
      });
    }

    const hostname = url.hostname.toLowerCase().replace(/\.$/, '');

    if (
      !hostname ||
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      hostname === 'metadata.google.internal' ||
      net.isIP(hostname)
    ) {
      return json(res, 400, {
        error: 'This hostname is not allowed. Use a public HTTPS domain.'
      });
    }

    const addresses = await dns.lookup(hostname, {
      all: true,
      verbatim: true
    });

    if (
      !addresses.length ||
      addresses.some((entry) => !isPublicAddress(entry.address))
    ) {
      return json(res, 400, {
        error: 'The hostname does not resolve exclusively to public IP addresses.'
      });
    }

    const selected = addresses[0];

    const result = await requestPinned(
      url,
      selected.address,
      selected.family
    );

    return json(res, 200, {
      url: url.toString(),
      ...result
    });

  } catch (error) {
    const message =
      error?.message || 'The request could not be completed.';

    return json(res, 502, {
      error: message.slice(0, 500)
    });
  }
}
