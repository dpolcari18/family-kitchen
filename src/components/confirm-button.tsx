"use client";
import { useActionState, useId, useRef } from "react";
import type { FormState } from "@/app/actions";
import { SubmitButton } from "./submit-button";

/** A button that always asks first. Escape and "No, go back" both cancel. */
export function ConfirmButton({ label, question, detail, confirm, action, className = "button-danger" }: {
  label: string; question: string; detail: string; confirm: string;
  action: () => Promise<FormState>; className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [state, run] = useActionState<FormState>(() => action(), {});
  return (
    <>
      <button type="button" className={className} onClick={() => dialog.current?.showModal()}>{label}</button>
      <dialog ref={dialog} aria-labelledby={title}
        className="m-auto w-[min(34rem,calc(100%-2rem))] rounded-xl border-2 border-line bg-paper p-6 text-ink backdrop:bg-ink/60">
        <h2 id={title}>{question}</h2>
        <p className="mt-3">{detail}</p>
        {state.error && <p role="alert" className="error mt-4">{state.error}</p>}
        <form action={run} className="mt-6 flex flex-wrap gap-3">
          <button type="button" className="button-plain" autoFocus onClick={() => dialog.current?.close()}>No, go back</button>
          <SubmitButton className="button-danger">{confirm}</SubmitButton>
        </form>
      </dialog>
    </>
  );
}
