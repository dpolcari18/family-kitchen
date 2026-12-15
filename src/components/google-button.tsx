import { headers } from "next/headers";
import { continueWithGoogle } from "@/app/actions";
import { SubmitButton } from "./submit-button";

/** Google refuses to sign people in inside these apps' built-in browsers. */
const IN_APP = /FBAN|FBAV|Instagram|Messenger|Line\/|Twitter|LinkedInApp|Snapchat|; wv\)/;

export async function GoogleButton({ inviteToken }: { inviteToken: string | null }) {
  const inApp = IN_APP.test((await headers()).get("user-agent") ?? "");
  return (
    <div className="grid gap-4">
      {inApp && (
        <p className="error">
          Google sign-in won’t work inside this app. Tap the menu (often three dots) and choose
          “Open in browser”, or copy the link into Safari or Chrome.
        </p>
      )}
      <form action={continueWithGoogle.bind(null, inviteToken)}>
        <SubmitButton className="button w-full">Continue with Google</SubmitButton>
      </form>
      <p className="text-soft">We keep only your name and email address. We never see your Google password.</p>
    </div>
  );
}
