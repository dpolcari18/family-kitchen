/** The plain centred page used before someone is inside. */
export function FrontDoor({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto grid w-full max-w-lg gap-6 px-5 py-12 sm:py-20">
      <p className="font-serif text-xl font-bold text-leaf">Family Kitchen</p>
      <h1>{title}</h1>
      {children}
    </main>
  );
}
