import Link from "next/link";
import { FrontDoor } from "@/components/front-door";
import { SignInOptions } from "@/components/sign-in-options";
import { JoinButton } from "@/components/join-button";
import { previewInvite } from "@/server/dal/families";
import { getViewer } from "@/server/session";

/** Shown at the invitation link, and again after coming back from Google. */
export async function Invitation({ token }: { token: string }) {
  const [invite, viewer] = await Promise.all([previewInvite(token), getViewer()]);
  if (!invite) {
    return (
      <FrontDoor title="This invitation no longer works">
        <p>Invitations work once and last for 7 days. Please ask the person who sent it for a new link.</p>
        <p><Link className="link inline-block py-2" href="/">{viewer ? "Go to my recipes" : "I already have an account"}</Link></p>
      </FrontDoor>
    );
  }
  return (
    <FrontDoor title={`Join ${invite.familyName}`}>
      <p className="text-xl">{invite.invitedBy} has invited you to share recipes with {invite.familyName}.</p>
      {viewer ? (
        <>
          <JoinButton token={token} familyName={invite.familyName} />
          <p className="text-soft">You are signed in as {viewer.firstName} ({viewer.email}).</p>
        </>
      ) : <SignInOptions inviteToken={token} />}
    </FrontDoor>
  );
}
