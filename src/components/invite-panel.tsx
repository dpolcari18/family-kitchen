"use client";
import { useActionState, useRef, useState } from "react";
import { createInvite, type FormState } from "@/app/actions";
import { SubmitButton } from "./submit-button";

export function InvitePanel({ familyId }: { familyId: string }) {
  const [state, action] = useActionState<FormState & { link?: string }>(createInvite.bind(null, familyId), {});
  const [copied, setCopied] = useState("");
  const box = useRef<HTMLInputElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(state.link!);
      setCopied(state.link!);
    } catch { box.current?.select(); }
  }
  return (
    <div className="grid max-w-2xl gap-4">
      <p>Each link lets <strong>one person</strong> join, and works for 7 days. Send it only to the person it is for.</p>
      {state.error && <p role="alert" className="error">{state.error}</p>}
      {state.link && (
        <div className="notice grid gap-3">
          <label className="font-semibold" htmlFor="invite-link">Your new invitation link</label>
          <input ref={box} id="invite-link" className="field" readOnly value={state.link} onFocus={(e) => e.target.select()} />
          <p>Copy it now. For safety, we can’t show it again.</p>
          <div><button type="button" className="button" onClick={copy}>Copy link</button></div>
          <p role="status" className="font-semibold text-leaf empty:hidden">{copied === state.link && "Copied. Paste it into a message."}</p>
        </div>
      )}
      <form action={action}>
        <SubmitButton className={state.link ? "button-plain" : "button"}>{state.link ? "Make another link" : "Create an invitation link"}</SubmitButton>
      </form>
    </div>
  );
}
