/**
 * Creates (or updates the password of) the administrator account.
 *
 *   npm run seed:admin
 *
 * Requires ADMIN_EMAIL + ADMIN_PASSWORD in the environment (or .env).
 * Existing data is never deleted; the script is idempotent.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma.js';

async function main(): Promise<void> {
  const email = (process.env.ADMIN_EMAIL ?? '').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD ?? '';
  const name = process.env.ADMIN_NAME ?? 'newgamer';

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error('[seed:admin] ADMIN_EMAIL is missing or invalid');
    process.exit(1);
  }
  if (password.length < 10) {
    console.error('[seed:admin] ADMIN_PASSWORD must be at least 10 characters');
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    await prisma.user.update({
      where: { email },
      data: { passwordHash, role: 'ADMIN', isActive: true, name },
    });
    console.log(`[seed:admin] Updated existing administrator: ${email}`);
  } else {
    await prisma.user.create({
      data: { email, name, passwordHash, role: 'ADMIN', isActive: true },
    });
    console.log(`[seed:admin] Created administrator: ${email}`);
  }

  await prisma.auditLog.create({
    data: {
      actorType: 'SYSTEM',
      action: existing ? 'admin.password.reset' : 'admin.created',
      entityType: 'User',
      metadata: { email },
    },
  });
}

main()
  .catch((err) => {
    console.error('[seed:admin] failed', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
