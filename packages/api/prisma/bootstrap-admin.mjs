// Run inside the API container so the password pepper matches the running server.
import console from 'node:console';
import { randomBytes } from 'node:crypto';
import process from 'node:process';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';
import { hashPassword } from '../dist/utils/password.js';

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

try {
  const password = randomBytes(24).toString('base64url');
  const passwordHash = await hashPassword(password);
  const created = await db.$transaction(
    async (tx) => {
      // The tenancy migration inserts this locked owner even on a fresh database.
      const existing = await tx.user.count({
        where: {
          NOT: { id: 'legacy-owner', email: 'legacy@local', passwordHash: '!locked!', role: 'viewer' },
        },
      });
      if (existing) return false;
      await tx.user.create({
        data: { email: 'admin@botfarm.local', passwordHash, role: 'admin', name: 'Admin' },
      });
      return true;
    },
    { isolationLevel: 'Serializable' },
  );
  if (created) {
    console.log(password);
  } else {
    console.error('Already initialized. No accounts were changed.');
    process.exitCode = 2;
  }
} finally {
  await db.$disconnect();
}
