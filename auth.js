const crypto = require('crypto');

function base64UrlEncode(value) {
  return Buffer.from(value)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, 'base64').toString('utf8');
}

function createToken(payload, secret, options = {}) {
  if (!secret) {
    throw new Error('JWT secret is required');
  }

  const now = Math.floor(Date.now() / 1000);
  const body = {
    ...payload,
    iat: payload.iat ?? now,
    exp: payload.exp ?? now + (options.ttlSeconds ?? 900),
  };

  const headerSegment = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadSegment = base64UrlEncode(JSON.stringify(body));
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

  return `${signingInput}.${signature}`;
}

function verifyToken(token, secret) {
  if (!token || !secret) {
    return null;
  }

  const parts = String(token).split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [headerSegment, payloadSegment, signature] = parts;
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

  if (expectedSignature !== signature) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(payloadSegment));
    if (payload.exp && Math.floor(Date.now() / 1000) >= payload.exp) {
      return null;
    }
    return payload;
  } catch (error) {
    return null;
  }
}

module.exports = {
  createToken,
  verifyToken,
};
