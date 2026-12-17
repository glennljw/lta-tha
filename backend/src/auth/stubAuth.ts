import type { RequestHandler } from 'express';
import { prisma } from '../db.js';
import { UnauthenticatedError } from '../errors/AppError.js';
import type { Role } from '../domain/lifecycle.js';

export interface AuthUser {
  id: string;
  name: string;
  role: Role;
}

declare global {
  // Express documents augmenting its Request type through this global namespace.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Stub auth: X-User-Id picks one of the seeded users. Not real authentication. */
export const stubAuth: RequestHandler = async (req, _res, next) => {
  const id = req.header('X-User-Id');
  if (!id) throw new UnauthenticatedError();

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new UnauthenticatedError();

  // The CHECK constraint role_valid guarantees the role is one of the two values.
  req.user = { id: user.id, name: user.name, role: user.role as Role };
  next();
};

/** For route handlers behind stubAuth, where `req.user` is always set. */
export function currentUser(req: Express.Request): AuthUser {
  if (!req.user) throw new UnauthenticatedError();
  return req.user;
}
