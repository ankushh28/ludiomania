import jwt from 'jsonwebtoken';
import { config } from '../config';

export interface TokenPayload {
  sub: string;
  sid: string;
}

export function signToken(userId: string, sessionId: string): string {
  return jwt.sign({ sub: userId, sid: sessionId } satisfies TokenPayload, config.JWT_SECRET, { expiresIn: '30d', algorithm: 'HS256' });
}

export function verifyToken(token: string): TokenPayload {
  const p = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] });
  if (typeof p === 'string' || !p.sub || !(p as TokenPayload).sid) throw new Error('Bad token');
  return p as TokenPayload;
}
