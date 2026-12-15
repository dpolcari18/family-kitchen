"use client";
import { useEffect } from "react";
import { signOut } from "@/app/actions";
import { SubmitButton } from "./submit-button";

/** Once a day, renew the sign-in so regular visitors are never signed out. */
export function KeepSignedIn() {
  useEffect(() => {
    try {
      const key = "renewed";
      if (Date.now() - Number(localStorage.getItem(key)) < 24 * 60 * 60 * 1000) return;
      fetch("/api/auth/get-session").then((r) => { if (r.ok) localStorage.setItem(key, String(Date.now())); }).catch(() => {});
    } catch { /* storage is unavailable; the sign-in still lasts 60 days */ }
  }, []);
  return null;
}

/** Also clears half-written recipes, in case the device is shared. */
export function SignOutButton() {
  return (
    <form action={signOut} onSubmit={() => { try { sessionStorage.clear(); localStorage.clear(); } catch {} }}>
      <SubmitButton className="button-plain">Sign out</SubmitButton>
    </form>
  );
}
