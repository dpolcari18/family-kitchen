import "server-only";
import { and, eq, or, sql } from "drizzle-orm";
import { withUser } from "@/server/db/client";
import { memberships, recipes, users } from "@/server/db/schema";
import { deletePhotos } from "@/server/photos";
import { requireUser } from "@/server/session";
import { AppError, checkId, translate } from "./errors";

/** Someone's name, if we are in a family together. */
export async function getPerson(personId: string) {
  const me = await requireUser();
  checkId(personId);
  return withUser(me.id, async (tx) => {
    const [person] = await tx.select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
      .from(users).where(and(eq(users.id, personId), or(
        eq(users.id, me.id),
        sql`exists (select 1 from ${memberships} a join ${memberships} b on a.family_id = b.family_id
            where a.user_id = ${me.id} and b.user_id = ${users.id})`,
      )));
    if (!person) throw new AppError("not_found");
    return person;
  });
}

export async function renameMe(firstName: string, lastName: string) {
  const me = await requireUser();
  await withUser(me.id, (tx) => tx.update(users).set({ firstName, lastName }).where(eq(users.id, me.id)));
}

export async function deleteMyAccount() {
  const me = await requireUser();
  const photos = await translate(withUser(me.id, async (tx) => {
    const mine = await tx.select({ photoKey: recipes.photoKey }).from(recipes).where(eq(recipes.authorId, me.id));
    await tx.execute(sql`select delete_my_account()`);
    return mine.map((r) => r.photoKey);
  }));
  await deletePhotos(photos);
}
