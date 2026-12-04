import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { prisma, toJsonSafe } from '../lib/prisma.js';
import { asyncHandler } from '../lib/security.js';
import { badRequest, notFound } from '../lib/errors.js';
import { sendOk } from '../lib/http.js';
import { authenticate, requireAdmin, requireSession } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { writeAuditLog } from '../middleware/observability.js';

const router = Router();

const selectUser = {
  id: true,
  email: true,
  name: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
} as const;

const createSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(100),
  password: z.string().min(10).max(200),
  role: z.nativeEnum(Role).default(Role.VIEWER),
});

const updateSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  role: z.nativeEnum(Role).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(10).max(200).optional(),
});

router.get(
  '/',
  authenticate,
  requireAdmin,
  requireSession,
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({ select: selectUser, orderBy: { createdAt: 'asc' } });
    sendOk(res, users);
  }),
);

router.post(
  '/',
  authenticate,
  requireAdmin,
  requireSession,
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof createSchema>;
    const email = body.email.toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw badRequest('Email is already registered');

    const user = await prisma.user.create({
      data: {
        email,
        name: body.name,
        role: body.role,
        passwordHash: await bcrypt.hash(body.password, 12),
      },
      select: selectUser,
    });

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorType: 'USER',
      action: 'user.created',
      entityType: 'User',
      entityId: user.id,
      metadata: { email: user.email, role: user.role },
      ip: req.ip,
    });

    sendOk(res, user, 201);
  }),
);

router.patch(
  '/:id',
  authenticate,
  requireAdmin,
  requireSession,
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof updateSchema>;
    const target = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!target) throw notFound('User not found');

    if (target.id === req.auth!.userId && body.isActive === false) {
      throw badRequest('You cannot deactivate your own account');
    }
    if (target.id === req.auth!.userId && body.role && body.role !== 'ADMIN') {
      throw badRequest('You cannot remove your own administrator role');
    }

    const user = await prisma.user.update({
      where: { id: target.id },
      data: {
        name: body.name,
        role: body.role,
        isActive: body.isActive,
        ...(body.password ? { passwordHash: await bcrypt.hash(body.password, 12) } : {}),
      },
      select: selectUser,
    });

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorType: 'USER',
      action: 'user.updated',
      entityType: 'User',
      entityId: user.id,
      metadata: { fields: Object.keys(body) },
      ip: req.ip,
    });

    sendOk(res, toJsonSafe(user));
  }),
);

router.delete(
  '/:id',
  authenticate,
  requireAdmin,
  requireSession,
  asyncHandler(async (req, res) => {
    const target = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!target) throw notFound('User not found');
    if (target.id === req.auth!.userId) throw badRequest('You cannot deactivate your own account');

    const user = await prisma.user.update({
      where: { id: target.id },
      data: { isActive: false },
      select: selectUser,
    });

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorType: 'USER',
      action: 'user.deactivated',
      entityType: 'User',
      entityId: user.id,
      ip: req.ip,
    });

    sendOk(res, toJsonSafe(user));
  }),
);

export default router;
