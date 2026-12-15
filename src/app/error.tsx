"use client";
import { FrontDoor } from "@/components/front-door";

export default function ErrorPage() {
  return (
    <FrontDoor title="Something went wrong">
      <p>It’s not your fault. Please wait a moment and try again.</p>
      <div><button type="button" className="button" onClick={() => location.reload()}>Try again</button></div>
    </FrontDoor>
  );
}
