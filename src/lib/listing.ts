export const PAGE_SIZE = 12;

export const SORTS = { newest: "Newest first", oldest: "Oldest first", az: "A to Z" } as const;
export type Sort = keyof typeof SORTS;
export type Listing = { q: string; sort: Sort; page: number };

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** Read search, sort and page from the address bar, ignoring anything odd. */
export function readListing(params: Params): Listing {
  const sort = one(params.sort);
  const page = Number(one(params.page));
  return {
    q: one(params.q).trim().slice(0, 100),
    sort: Object.hasOwn(SORTS, sort) ? (sort as Sort) : "newest",
    page: Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1,
  };
}

export function listingHref(path: string, { q, sort, page }: Listing) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (sort !== "newest") params.set("sort", sort);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
