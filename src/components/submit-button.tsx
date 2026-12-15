"use client";
import { useFormStatus } from "react-dom";

export function SubmitButton({ children, className = "button", busy = "Please wait…" }: {
  children: React.ReactNode; className?: string; busy?: string;
}) {
  const { pending } = useFormStatus();
  return <button type="submit" className={className} disabled={pending}>{pending ? busy : children}</button>;
}
