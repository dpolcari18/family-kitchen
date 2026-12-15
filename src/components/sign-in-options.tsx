import { signInForDev } from "@/app/actions";
import { listDevPeople } from "@/server/dev-sign-in";
import { devSignInEnabled, googleSignInEnabled } from "@/server/sign-in-methods";
import { GoogleButton } from "./google-button";
import { SubmitButton } from "./submit-button";

/** Google on the real site; on this computer, also (or only) dev sign-in. */
export async function SignInOptions({ inviteToken }: { inviteToken: string | null }) {
  if (!devSignInEnabled()) return <GoogleButton inviteToken={inviteToken} />;
  return (
    <>
      <DevSignIn inviteToken={inviteToken} />
      {googleSignInEnabled() && <GoogleButton inviteToken={inviteToken} />}
    </>
  );
}

async function DevSignIn({ inviteToken }: { inviteToken: string | null }) {
  const people = await listDevPeople();
  const action = signInForDev.bind(null, inviteToken);
  return (
    <section className="grid gap-4 rounded-lg border-2 border-dashed border-line p-4" aria-labelledby="dev-sign-in">
      <h2 id="dev-sign-in">Sign in as… (this computer only)</h2>
      {people.length > 0 && (
        <ul className="grid gap-1">
          {people.map((person) => (
            <li key={person.id}>
              <form action={action}>
                <input type="hidden" name="userId" value={person.id} />
                <SubmitButton className="button w-full">
                  {person.firstName} {person.lastName}
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      )}
      <form action={action} className="grid gap-1">
        <label className="label" htmlFor="dev-first-name">{people.length ? "Or someone new" : "Your first name"}</label>
        <input className="field" id="dev-first-name" name="firstName" required maxLength={60} autoComplete="off" />
        <SubmitButton className="button">Sign in</SubmitButton>
      </form>
    </section>
  );
}
