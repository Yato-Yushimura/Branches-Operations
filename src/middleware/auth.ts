import type { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/security.ts';
import {
  getUserByUid,
  resolveAuthenticatedUserByUidOrEmail,
  type SafeUserRecord,
} from '../db/users.ts';

export interface AuthRequest extends Request {
  authUser?: SafeUserRecord;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Empty token' });
  }

  // 1. Check server-signed custom session token
  if (token.startsWith('bl_sess_')) {
    const payload = verifySessionToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'Unauthorized: Session expired or invalid' });
    }
    const dbUser = await getUserByUid(payload.uid);
    if (!dbUser) {
      return res.status(403).json({ error: 'Account inactive or removed' });
    }
    req.authUser = dbUser;
    return next();
  }

  // 2. Otherwise verify Firebase ID token
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    const dbUser = await resolveAuthenticatedUserByUidOrEmail({
      uid: decodedToken.uid,
      email: decodedToken.email || '',
      displayName: typeof decodedToken.name === 'string' ? decodedToken.name : null,
    });
    req.authUser = dbUser;
    return next();
  } catch (error: any) {
    const msg = String(error?.message || '');
    if (msg.includes('Access restricted') || msg.includes('deactivated')) {
      return res.status(403).json({ error: msg });
    }
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.authUser.role !== 'admin') {
    return res.status(403).json({
      error: 'Forbidden: Only an administrator can perform this action.',
    });
  }
  return next();
};
