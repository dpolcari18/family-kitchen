import { redirect } from "next/navigation";
import { NewFamilyForm } from "@/components/name-forms";
import { listMyFamilies } from "@/server/dal/families";
import { requireUser } from "@/server/session";

export default async function HomePage() {
  const me = await requireUser();
  const [family] = await listMyFamilies();
  if (family) redirect(`/families/${family.id}`);
  return (
    <>
      <h1>Welcome, {me.firstName}</h1>
      <p className="max-w-2xl">You are not in a family yet. If someone sent you an invitation link, open it now.
        Otherwise, start a family here and invite your relatives.</p>
      <NewFamilyForm />
    </>
  );
}
