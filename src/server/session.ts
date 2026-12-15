import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/server/auth";

export type Viewer = { id: string; firstName: string; lastName: string; email: string };

export const getViewer = cache(async (): Promise<Viewer | null> => {
  // Pages can't set cookies, so renewal is left to <KeepSignedIn />.
  const session = await auth().api.getSession({ headers: await headers(), query: { disableRefresh: true } });
  if (!session) return null;
  const { id, firstName, lastName, email } = session.user;
  return { id, firstName, lastName: lastName ?? "", email };
});

/** Every function in src/server/dal starts here. */
export async function requireUser(): Promise<Viewer> {
  return (await getViewer()) ?? redirect("/sign-in");
}
