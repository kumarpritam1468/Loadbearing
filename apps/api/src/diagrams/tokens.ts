import { createHash, timingSafeEqual } from 'node:crypto';
import { nanoid } from 'nanoid';

/** 21 characters, about 126 random bits: links cannot be guessed or enumerated. */
export const newSlug = () => nanoid();
export const SLUG_PATTERN = /^[A-Za-z0-9_-]{21}$/;

export const newEditToken = () => nanoid(32);

/** A plain hash is enough: the token is long and random, so there is nothing to brute-force. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const tokenMatches = (token: string, hash: string) =>
  timingSafeEqual(Buffer.from(hashToken(token)), Buffer.from(hash));
