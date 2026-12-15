import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Invitation } from "@/components/invitation";
import { INVITE_COOKIE } from "@/server/invite-token";

export const metadata: Metadata = { title: "Your invitation" };

/** Where Google sends invited people back to. The link waits in a cookie. */
export default async function JoinPage() {
  const token = (await cookies()).get(INVITE_COOKIE)?.value;
  if (!token) redirect("/");
  return <Invitation token={token} />;
}
