import type { Metadata } from "next";
import { Invitation } from "@/components/invitation";

export const metadata: Metadata = { title: "Your invitation" };

// Messaging apps open links to build previews, so this page changes nothing.
export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return <Invitation token={(await params).token} />;
}
