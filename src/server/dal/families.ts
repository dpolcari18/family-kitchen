import "server-only";
import { and, asc, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { withUser, type Tx } from "@/server/db/client";
import { families, invites, memberships, users } from "@/server/db/schema";
import { hashInviteToken, isInviteToken, newInviteToken } from "@/server/invite-token";
import { requireUser } from "@/server/session";
import { AppError, checkId, translate } from "./errors";

export async function requireMember(tx: Tx, familyId: string, userId: string, role?: "owner") {
  const [row] = await tx.select({ role: memberships.role }).from(memberships)
    .where(and(eq(memberships.familyId, familyId), eq(memberships.userId, userId)));
  if (!row || (role && row.role !== role)) throw new AppError("not_found");
  return row.role;
}

export async function listMyFamilies() {
  const me = await requireUser();
  return withUser(me.id, (tx) =>
    tx.select({ id: families.id, name: families.name }).from(families)
      .innerJoin(memberships, eq(memberships.familyId, families.id))
      .where(eq(memberships.userId, me.id))
      .orderBy(asc(memberships.joinedAt), asc(families.id)));
}

export async function getFamily(familyId: string) {
  const me = await requireUser();
  checkId(familyId);
  return withUser(me.id, async (tx) => {
    const role = await requireMember(tx, familyId, me.id);
    const [family] = await tx.select({ id: families.id, name: families.name }).from(families)
      .where(eq(families.id, familyId));
    return { ...family, role };
  });
}

export async function createFamily(name: string) {
  const me = await requireUser();
  return withUser(me.id, async (tx) => {
    const { rows } = await tx.execute<{ id: string }>(sql`select create_family(${name}) as id`);
    return rows[0].id;
  });
}

export async function renameFamily(familyId: string, name: string) {
  const me = await requireUser();
  checkId(familyId);
  await withUser(me.id, async (tx) => {
    await requireMember(tx, familyId, me.id, "owner");
    await tx.update(families).set({ name }).where(eq(families.id, familyId));
  });
}

export async function listMembers(familyId: string) {
  const me = await requireUser();
  checkId(familyId);
  return withUser(me.id, async (tx) => {
    await requireMember(tx, familyId, me.id);
    return tx.select({
      id: users.id, firstName: users.firstName, lastName: users.lastName, role: memberships.role,
    }).from(memberships).innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.familyId, familyId))
      .orderBy(asc(users.firstName), asc(users.lastName));
  });
}

export async function removeMember(familyId: string, userId: string) {
  const me = await requireUser();
  checkId(familyId, userId);
  await translate(withUser(me.id, async (tx) => {
    await requireMember(tx, familyId, me.id, "owner");
    await tx.execute(sql`select remove_member(${familyId}, ${userId})`);
  }));
}

export async function makeOwner(familyId: string, userId: string) {
  const me = await requireUser();
  checkId(familyId, userId);
  await translate(withUser(me.id, async (tx) => {
    await requireMember(tx, familyId, me.id, "owner");
    await tx.execute(sql`select make_owner(${familyId}, ${userId})`);
  }));
}

export async function leaveFamily(familyId: string) {
  const me = await requireUser();
  checkId(familyId);
  await translate(withUser(me.id, async (tx) => {
    await requireMember(tx, familyId, me.id);
    await tx.execute(sql`select leave_family(${familyId})`);
  }));
}

/** Returns the secret link token. It is shown once and cannot be recovered. */
export async function createInvite(familyId: string) {
  const me = await requireUser();
  checkId(familyId);
  const token = newInviteToken();
  await withUser(me.id, async (tx) => {
    await requireMember(tx, familyId, me.id, "owner");
    // Raw SQL because Drizzle would also name columns this role may not write.
    await tx.execute(sql`insert into invites (family_id, token_hash, created_by)
      values (${familyId}, ${hashInviteToken(token)}, ${me.id})`);
  });
  return token;
}

export async function listOpenInvites(familyId: string) {
  const me = await requireUser();
  checkId(familyId);
  return withUser(me.id, async (tx) => {
    await requireMember(tx, familyId, me.id, "owner");
    return tx.select({
      id: invites.id, createdAt: invites.createdAt, expiresAt: invites.expiresAt, invitedBy: users.firstName,
    }).from(invites).innerJoin(users, eq(users.id, invites.createdBy))
      .where(and(eq(invites.familyId, familyId), isNull(invites.usedAt), gt(invites.expiresAt, sql`now()`)))
      .orderBy(desc(invites.createdAt));
  });
}

export async function cancelInvite(familyId: string, inviteId: string) {
  const me = await requireUser();
  checkId(familyId, inviteId);
  await withUser(me.id, async (tx) => {
    await requireMember(tx, familyId, me.id, "owner");
    await tx.delete(invites).where(and(eq(invites.id, inviteId), eq(invites.familyId, familyId)));
  });
}

/**
 * The one function that works signed out: whoever holds the link may see the
 * family's name and the inviter's first name. Looking never uses up the link.
 */
export async function previewInvite(token: unknown) {
  if (!isInviteToken(token)) return null;
  return withUser(null, async (tx) => {
    const { rows } = await tx.execute<{ family_name: string; invited_by: string }>(
      sql`select family_name, invited_by from invite_preview(${hashInviteToken(token)})`);
    return rows[0] ? { familyName: rows[0].family_name, invitedBy: rows[0].invited_by } : null;
  });
}

export async function acceptInvite(token: unknown) {
  const me = await requireUser();
  if (!isInviteToken(token)) throw new AppError("invite_invalid");
  return translate(withUser(me.id, async (tx) => {
    const { rows } = await tx.execute<{ id: string }>(
      sql`select accept_invite(${hashInviteToken(token)}) as id`);
    return rows[0].id;
  }));
}
