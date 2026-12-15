"use client";
import { useActionState } from "react";
import { acceptInvite, type FormState } from "@/app/actions";
import { SubmitButton } from "./submit-button";

export function JoinButton({ token, familyName }: { token: string; familyName: string }) {
  const [state, action] = useActionState<FormState>(acceptInvite.bind(null, token), {});
  return (
    <form action={action} className="grid gap-4">
      {state.error && <p role="alert" className="error">{state.error}</p>}
      <SubmitButton className="button w-full">Join {familyName}</SubmitButton>
    </form>
  );
}
