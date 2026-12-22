"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav({ homeHref }: { homeHref: string }) {
  const path = usePathname();
  const items = [
    { href: homeHref, label: "Family", here: path === "/" || path.startsWith("/families") },
    { href: "/my-recipes", label: "My recipes", here: path === "/my-recipes" },
    { href: "/favorites", label: "Favorites", here: path === "/favorites" },
    { href: "/grocery-list", label: "Grocery list", here: path === "/grocery-list" },
    { href: "/account", label: "My account", here: path === "/account" },
  ];
  return (
    <nav aria-label="Main" className="flex flex-wrap gap-x-2">
      {items.map(({ href, label, here }) => (
        <Link key={href} href={href} aria-current={here ? "page" : undefined}
          className={`flex min-h-12 items-center border-b-4 px-3 font-semibold break-words ${here ? "border-leaf" : "border-transparent hover:border-line"}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
