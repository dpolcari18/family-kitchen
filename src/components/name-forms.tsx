"use client";
import { useActionState } from "react";
import { createFamily, renameFamily, renameMe, type FormState } from "@/app/actions";
import { SubmitButton } from "./submit-button";

export function Field({ name, label, hint, error, optional, rows, ...input }: {
  name: string; label: string; hint?: string; error?: string; optional?: boolean; rows?: number;
  maxLength?: number; autoComplete?: string; defaultValue?: string; value?: string;
  onChange?: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
}) {
  const described = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(" ") || undefined;
  const shared = {
    id: name, name, className: "field", required: !optional,
    "aria-describedby": described, "aria-invalid": error ? true : undefined, ...input,
  };
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}{optional && <span className="font-normal text-soft"> (optional)</span>}
      </label>
      {hint && <p id={`${name}-hint`} className="hint">{hint}</p>}
      {error && <p id={`${name}-error`} className="mb-2 font-semibold text-brick">{error}</p>}
      {rows ? <textarea rows={rows} {...shared} /> : <input type="text" {...shared} />}
    </div>
  );
}

function Outcome({ state }: { state: FormState }) {
  if (state.error) return <p role="alert" className="error">{state.error}</p>;
  return <p role="status" className="font-semibold text-leaf empty:hidden">{state.done}</p>;
}

export function NewFamilyForm() {
  const [state, action] = useActionState(createFamily, {});
  return (
    <form action={action} className="grid max-w-xl gap-5">
      <Outcome state={state} />
      <Field name="name" label="Family name" hint="For example: The Rossi family" maxLength={80} error={state.fields?.name} />
      <div><SubmitButton>Create family</SubmitButton></div>
    </form>
  );
}

export function RenameFamilyForm({ familyId, name }: { familyId: string; name: string }) {
  const [state, action] = useActionState(renameFamily.bind(null, familyId), {});
  return (
    <form action={action} className="grid max-w-xl gap-4">
      <Field key={name} name="name" label="Family name" maxLength={80} defaultValue={name} error={state.fields?.name} />
      <Outcome state={state} />
      <div><SubmitButton className="button-plain">Save family name</SubmitButton></div>
    </form>
  );
}

export function RenameMeForm({ firstName, lastName }: { firstName: string; lastName: string }) {
  const [state, action] = useActionState(renameMe, {});
  return (
    <form action={action} className="grid max-w-xl gap-4">
      <Field key={`f-${firstName}`} name="firstName" label="First name" maxLength={60} autoComplete="given-name"
        defaultValue={firstName} error={state.fields?.firstName} />
      <Field key={`l-${lastName}`} name="lastName" label="Last name" optional maxLength={60} autoComplete="family-name"
        defaultValue={lastName} error={state.fields?.lastName} />
      <Outcome state={state} />
      <div><SubmitButton className="button-plain">Save my name</SubmitButton></div>
    </form>
  );
}
