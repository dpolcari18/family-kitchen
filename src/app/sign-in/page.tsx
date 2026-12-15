import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FrontDoor } from "@/components/front-door";
import { SignInOptions } from "@/components/sign-in-options";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  if (await getViewer()) redirect("/");
  const { error, goodbye } = await searchParams;
  return (
    <FrontDoor title="Welcome">
      {goodbye && <p role="status" className="notice">Your account and recipes have been deleted.</p>}
      {error && (
        <p role="alert" className="error">
          {error === "access_denied" ? "Sign-in was cancelled. You can try again below."
            : error === "dev" ? "Please choose someone, or type a first name."
            : "We couldn’t sign you in. If you are new here, open the invitation link you were sent, or ask your family for a new one. If you have been here before, choose the same Google account as last time."}
        </p>
      )}
      <p>This is a private place for our family’s recipes. If you are new, please start from your invitation link.</p>
      <SignInOptions inviteToken={null} />
    </FrontDoor>
  );
}
