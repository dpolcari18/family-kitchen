import type { Metadata } from "next";
import { NewFamilyForm } from "@/components/name-forms";

export const metadata: Metadata = { title: "Start a family" };

export default function NewFamilyPage() {
  return (
    <>
      <h1>Start another family</h1>
      <p className="max-w-2xl">You can be in several families. Each one sees only the recipes shared with it.</p>
      <NewFamilyForm />
    </>
  );
}
