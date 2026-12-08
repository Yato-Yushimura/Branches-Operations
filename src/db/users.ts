import crypto from 'node:crypto';
import { asc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { activityLogs, users } from './schema.ts';
import {
  hashPassword,
  timingSafeSecretMatch,
  verifyPassword,
} from '../lib/security.ts';

const envAdminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
export const DESIGNATED_ADMIN_EMAIL = (
  envAdminEmail.includes('@') ? envAdminEmail : 'GodBaconMaster5@gmail.com'
)
  .trim()
  .toLowerCase();

export interface SafeUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'staff';
  assignedBranchId: number | null;
  isActive: boolean;
  createdByEmail: string;
  createdAt: string;
}

function toSafeUser(row: typeof users.$inferSelect): SafeUserRecord {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    displayName: row.displayName || row.email.split('@')[0] || 'User',
    role: row.role === 'admin' ? 'admin' : 'staff',
    assignedBranchId: row.assignedBranchId ?? null,
    isActive: row.isActive,
    createdByEmail: row.createdByEmail,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getAuthBootstrapStatus(): Promise<{
  adminInitialized: boolean;
  designatedAdminEmail: string;
}> {
  const adminRows = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.role, 'admin'));

  const envPassConfigured = Boolean(
    envAdminEmail.includes('@') &&
      process.env.ADMIN_PASSWORD &&
      process.env.ADMIN_PASSWORD.trim().length >= 8
  );

  const hasPasswordAdmin = adminRows.some((r) => Boolean(r.passwordHash));
  return {
    adminInitialized: adminRows.length > 0 && (hasPasswordAdmin || envPassConfigured),
    designatedAdminEmail: DESIGNATED_ADMIN_EMAIL,
  };
}

export async function claimInitialAdmin(input: {
  email: string;
  displayName: string;
  password: string;
}): Promise<SafeUserRecord> {
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new Error('Please enter a valid admin email address.');
  }
  if (!input.password || input.password.length < 8) {
    throw new Error('Admin password must be at least 8 characters long.');
  }

  const existingAdmins = await db
    .select()
    .from(users)
    .where(eq(users.role, 'admin'));

  const envPassConfigured = Boolean(
    envAdminEmail.includes('@') &&
      process.env.ADMIN_PASSWORD &&
      process.env.ADMIN_PASSWORD.trim().length >= 8
  );
  if (envPassConfigured) {
    throw new Error('Admin password is managed by server environment configuration.');
  }

  const alreadyHasPasswordAdmin = existingAdmins.some((a) => Boolean(a.passwordHash));
  if (alreadyHasPasswordAdmin) {
    throw new Error('Admin account has already been initialized.');
  }

  const passwordHash = hashPassword(input.password);
  const existingEmailMatch = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizedEmail}`);

  if (existingEmailMatch.length > 0) {
    const existing = existingEmailMatch[0];
    if (existingAdmins.length > 0 && existing.role !== 'admin') {
      throw new Error('Admin account has already been initialized.');
    }
    const [updated] = await db
      .update(users)
      .set({
        role: 'admin',
        displayName: input.displayName.trim() || existing.displayName || 'Administrator',
        passwordHash,
        isActive: true,
      })
      .where(eq(users.id, existing.id))
      .returning();
    return toSafeUser(updated);
  }

  if (existingAdmins.length > 0) {
    throw new Error('Admin account has already been initialized.');
  }

  const [created] = await db
    .insert(users)
    .values({
      uid: `admin:${crypto.randomUUID()}`,
      email: normalizedEmail,
      displayName: input.displayName.trim() || 'Administrator',
      role: 'admin',
      passwordHash,
      isActive: true,
      createdByEmail: normalizedEmail,
    })
    .returning();

  await db.insert(activityLogs).values({
    ownerUid: created.uid,
    branchId: null,
    entityType: 'admin',
    action: 'initialized',
    summary: `Initialized primary admin account (${normalizedEmail})`,
    actorEmail: normalizedEmail,
  });

  return toSafeUser(created);
}

export async function authenticateWithPassword(
  email: string,
  password: string
): Promise<SafeUserRecord> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    throw new Error('Email and password are required.');
  }

  const envAdminPass = process.env.ADMIN_PASSWORD?.trim();
  if (
    envAdminPass &&
    envAdminPass.length >= 8 &&
    normalizedEmail === DESIGNATED_ADMIN_EMAIL &&
    timingSafeSecretMatch(password, envAdminPass)
  ) {
    const existing = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${normalizedEmail}`);
    if (existing.length > 0) {
      const [updated] = await db
        .update(users)
        .set({ role: 'admin', isActive: true })
        .where(eq(users.id, existing[0].id))
        .returning();
      return toSafeUser(updated);
    }
    const [created] = await db
      .insert(users)
      .values({
        uid: `admin:${crypto.randomUUID()}`,
        email: normalizedEmail,
        displayName: 'Administrator',
        role: 'admin',
        isActive: true,
        createdByEmail: normalizedEmail,
      })
      .returning();
    return toSafeUser(created);
  }

  const rows = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizedEmail}`);

  const found = rows[0];
  if (!found || !verifyPassword(password, found.passwordHash)) {
    throw new Error('Invalid email or password.');
  }
  if (!found.isActive) {
    throw new Error('This account has been deactivated by an administrator.');
  }

  return toSafeUser(found);
}

export async function resolveAuthenticatedUserByUidOrEmail(params: {
  uid: string;
  email: string;
  displayName?: string | null;
}): Promise<SafeUserRecord> {
  const normalizedEmail = params.email.trim().toLowerCase();
  if (!normalizedEmail) {
    throw new Error('Authenticated account is missing an email address.');
  }

  // First check by Firebase/local UID
  const byUid = await db.select().from(users).where(eq(users.uid, params.uid));
  if (byUid.length > 0) {
    const record = byUid[0];
    if (!record.isActive) {
      throw new Error('This account has been deactivated by an administrator.');
    }
    if (params.displayName && params.displayName !== record.displayName) {
      const [updated] = await db
        .update(users)
        .set({ displayName: params.displayName })
        .where(eq(users.id, record.id))
        .returning();
      return toSafeUser(updated);
    }
    return toSafeUser(record);
  }

  // Next check if Admin pre-created this user by email (or admin claimed locally first)
  const byEmail = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizedEmail}`);

  if (byEmail.length > 0) {
    const record = byEmail[0];
    if (!record.isActive) {
      throw new Error('This account has been deactivated by an administrator.');
    }
    // Bind real Firebase UID cleanly if the account previously had a placeholder UID
    const nextUid = record.uid.startsWith('local:') || record.uid.startsWith('admin:')
      ? params.uid
      : record.uid;
    const [updated] = await db
      .update(users)
      .set({
        uid: nextUid,
        ...(params.displayName ? { displayName: params.displayName } : {}),
      })
      .where(eq(users.id, record.id))
      .returning();
    return toSafeUser(updated);
  }

  // Only the designated owner email can auto-bootstrap as Admin when signing in with Google
  if (normalizedEmail === DESIGNATED_ADMIN_EMAIL) {
    const [created] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: normalizedEmail,
        displayName: params.displayName || 'Administrator',
        role: 'admin',
        isActive: true,
        createdByEmail: normalizedEmail,
      })
      .returning();
    return toSafeUser(created);
  }

  // Strict Admin-only user creation enforcement
  throw new Error(
    'Access restricted. Only user accounts created by an administrator can sign in.'
  );
}

export async function getUserByUid(uid: string): Promise<SafeUserRecord | null> {
  const rows = await db.select().from(users).where(eq(users.uid, uid));
  if (!rows[0] || !rows[0].isActive) return null;
  return toSafeUser(rows[0]);
}

export async function listAllUsers(): Promise<SafeUserRecord[]> {
  const rows = await db.select().from(users).orderBy(asc(users.id));
  return rows.map(toSafeUser);
}

export async function createUserByAdmin(input: {
  email: string;
  displayName: string;
  role: 'admin' | 'staff';
  password: string;
  assignedBranchId: number | null;
  actorEmail: string;
}): Promise<SafeUserRecord> {
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new Error('Please enter a valid user email.');
  }
  if (!input.displayName || input.displayName.trim().length < 2) {
    throw new Error('Display name must be at least 2 characters.');
  }
  if (!input.password || input.password.length < 8) {
    throw new Error('Initial password must be at least 8 characters.');
  }

  const existing = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizedEmail}`);
  if (existing.length > 0) {
    throw new Error('A user with this email address already exists.');
  }

  const safeRole = input.role === 'admin' ? 'admin' : 'staff';
  const [created] = await db
    .insert(users)
    .values({
      uid: `local:${crypto.randomUUID()}`,
      email: normalizedEmail,
      displayName: input.displayName.trim(),
      role: safeRole,
      passwordHash: hashPassword(input.password),
      assignedBranchId: input.assignedBranchId || null,
      isActive: true,
      createdByEmail: input.actorEmail,
    })
    .returning();

  await db.insert(activityLogs).values({
    ownerUid: created.uid,
    branchId: input.assignedBranchId || null,
    entityType: 'user',
    action: 'created',
    summary: `Admin created ${safeRole} account for ${normalizedEmail}`,
    actorEmail: input.actorEmail,
  });

  return toSafeUser(created);
}

export async function updateUserByAdmin(
  userId: number,
  updates: {
    role?: 'admin' | 'staff';
    isActive?: boolean;
    assignedBranchId?: number | null;
    password?: string;
  },
  actorUid: string,
  actorEmail: string
): Promise<SafeUserRecord> {
  const rows = await db.select().from(users).where(eq(users.id, userId));
  const target = rows[0];
  if (!target) {
    throw new Error('User not found.');
  }

  if (target.uid === actorUid && updates.isActive === false) {
    throw new Error('You cannot deactivate your own active admin session.');
  }
  if (target.uid === actorUid && updates.role === 'staff') {
    throw new Error('You cannot demote your own admin account.');
  }
  if (updates.password !== undefined && updates.password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }

  const [updated] = await db
    .update(users)
    .set({
      ...(updates.role ? { role: updates.role === 'admin' ? 'admin' : 'staff' } : {}),
      ...(updates.isActive !== undefined ? { isActive: updates.isActive } : {}),
      ...(updates.assignedBranchId !== undefined
        ? { assignedBranchId: updates.assignedBranchId }
        : {}),
      ...(updates.password ? { passwordHash: hashPassword(updates.password) } : {}),
    })
    .where(eq(users.id, userId))
    .returning();

  await db.insert(activityLogs).values({
    ownerUid: actorUid,
    branchId: updated.assignedBranchId ?? null,
    entityType: 'user',
    action: 'updated',
    summary: `Updated account settings for ${updated.email} (${updated.role}, ${updated.isActive ? 'active' : 'disabled'})`,
    actorEmail,
  });

  return toSafeUser(updated);
}

export async function deleteUserByAdmin(
  userId: number,
  actorUid: string,
  actorEmail: string
): Promise<void> {
  const rows = await db.select().from(users).where(eq(users.id, userId));
  const target = rows[0];
  if (!target) {
    throw new Error('User not found.');
  }
  if (target.uid === actorUid) {
    throw new Error('You cannot delete your own active admin account.');
  }

  await db.delete(users).where(eq(users.id, userId));
  await db.insert(activityLogs).values({
    ownerUid: actorUid,
    branchId: null,
    entityType: 'user',
    action: 'deleted',
    summary: `Removed user account ${target.email}`,
    actorEmail,
  });
}
