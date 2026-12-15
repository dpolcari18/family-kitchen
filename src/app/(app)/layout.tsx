import Link from "next/link";
import { Nav } from "@/components/nav";
import { KeepSignedIn } from "@/components/session";
import { listMyFamilies } from "@/server/dal/families";
import { requireUser } from "@/server/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  const families = await listMyFamilies();
  return (
    <>
      <a href="#content" className="button sr-only focus:not-sr-only focus:absolute focus:m-2">Skip to the page</a>
      <header className="border-b-2 border-rule bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-6 px-4 pt-3">
          <Link href="/" className="py-2 font-serif text-xl font-bold text-leaf">Family Kitchen</Link>
          <Nav homeHref={families[0] ? `/families/${families[0].id}` : "/"} />
        </div>
      </header>
      <main id="content" className="mx-auto grid max-w-4xl gap-8 px-4 py-8 sm:py-12">{children}</main>
      <KeepSignedIn />
    </>
  );
}
