import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { asyncHandler } from '../lib/security.js';
import { badRequest, unauthorized } from '../lib/errors.js';
import { sendOk } from '../lib/http.js';
import { signAccessToken } from '../lib/auth.js';
import { authenticate } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { writeAuditLog } from '../middleware/observability.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(200),
});

router.post(
  '/login',
  authRateLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as z.infer<typeof loginSchema>;

    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    // Always compare against a hash to keep timing consistent for unknown emails.
    const hash = user?.passwordHash ?? '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv';
    const valid = await bcrypt.compare(password, hash);

    if (!user || !valid || !user.isActive) {
      await writeAuditLog({
        actorType: 'SYSTEM',
        action: 'auth.login.failed',
        entityType: 'User',
        entityId: user?.id,
        metadata: { email },
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      });
      throw unauthorized('Invalid email or password');
    }

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await writeAuditLog({
      actorId: user.id,
      actorType: 'USER',
      action: 'auth.login',
      entityType: 'User',
      entityId: user.id,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    const token = signAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    });

    sendOk(res, {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        lastLoginAt: user.lastLoginAt,
      },
    });
  }),
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.auth!.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
    if (!user) throw unauthorized();
    sendOk(res, { user, authType: req.auth!.type, scopes: req.auth!.scopes });
  }),
);

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(10).max(200),
});

router.post(
  '/change-password',
  authenticate,
  validate(changePasswordSchema),
  asyncHandler(async (req, res) => {
    if (req.auth!.type !== 'user') throw badRequest('API tokens cannot change passwords');
    const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>;

    const user = await prisma.user.findUnique({ where: { id: req.auth!.userId } });
    if (!user) throw unauthorized();
    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) throw badRequest('Current password is incorrect');

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(newPassword, 12) },
    });
    await writeAuditLog({
      actorId: user.id,
      actorType: 'USER',
      action: 'auth.password.changed',
      entityType: 'User',
      entityId: user.id,
      ip: req.ip,
    });

    sendOk(res, { message: 'Password updated' });
  }),
);

export default router;
