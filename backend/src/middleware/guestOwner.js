import { randomUUID } from 'node:crypto';

const OWNER_COOKIE = 'nova_owner';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COOKIE_LIFETIME = 180 * 24 * 60 * 60 * 1000;

export function createGuestOwnerMiddleware({ secureCookie = false } = {}) {
  return function guestOwner(req, res, next) {
    const savedOwnerId = req.signedCookies?.[OWNER_COOKIE];
    const ownerId = typeof savedOwnerId === 'string' && UUID_PATTERN.test(savedOwnerId)
      ? savedOwnerId
      : randomUUID();

    if (ownerId !== savedOwnerId) {
      res.cookie(OWNER_COOKIE, ownerId, {
        httpOnly: true,
        secure: secureCookie,
        sameSite: 'lax',
        signed: true,
        path: '/',
        maxAge: COOKIE_LIFETIME,
      });
    }

    res.locals.ownerId = ownerId;
    return next();
  };
}
