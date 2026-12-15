"use client";
import Form from "next/form";
import { SORTS, type Listing } from "@/lib/listing";

export function ListControls({ path, listing }: { path: string; listing: Listing }) {
  return (
    <Form action={path} role="search" className="flex flex-wrap items-end gap-4">
      <div className="min-w-0 flex-[2_1_16rem]">
        <label className="label" htmlFor="q">Search recipes</label>
        <input key={listing.q} className="field" id="q" name="q" type="search" maxLength={100} defaultValue={listing.q} />
      </div>
      <div className="flex-[1_1_11rem]">
        <label className="label" htmlFor="sort">Sort by</label>
        <select key={listing.sort} className="field" id="sort" name="sort" defaultValue={listing.sort}
          onChange={(event) => event.currentTarget.form?.requestSubmit()}>
          {Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <button type="submit" className="button-plain">Search</button>
    </Form>
  );
}
