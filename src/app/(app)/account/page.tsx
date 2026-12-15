import type { Metadata } from "next";
import Link from "next/link";
import { deleteMyAccount } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { RenameMeForm } from "@/components/name-forms";
import { SignOutButton } from "@/components/session";
import { listMyFamilies } from "@/server/dal/families";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const me = await requireUser();
  const families = await listMyFamilies();
  return (
    <>
      <h1>My account</h1>
      <section className="grid gap-4">
        <h2>My name</h2>
        <RenameMeForm firstName={me.firstName} lastName={me.lastName} />
        <p className="text-soft">You sign in as {me.email}. Only you can see this address.</p>
      </section>
      <section className="grid justify-items-start gap-3">
        <h2>My families</h2>
        <ul>
          {families.map((f) => <li key={f.id}><Link className="link inline-block py-2" href={`/families/${f.id}`}>{f.name}</Link></li>)}
        </ul>
        <Link className="button-plain" href="/families/new">Start another family</Link>
      </section>
      <section className="grid justify-items-start gap-3"><h2>Sign out</h2><SignOutButton /></section>
      <section className="grid justify-items-start gap-3">
        <h2>Delete my account</h2>
        <p>This deletes your name, email address and all of your recipes.</p>
        <ConfirmButton label="Delete my account" confirm="Yes, delete everything" question="Delete your account and all your recipes?"
          detail="Your recipes will disappear for everyone. This can’t be undone." action={deleteMyAccount} />
      </section>
    </>
  );
}
