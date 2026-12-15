import Link from "next/link";
import { FrontDoor } from "@/components/front-door";

export default function NotFound() {
  return (
    <FrontDoor title="We couldn’t find that page">
      <p>It may have been removed, or it may not be shared with you.</p>
      <div><Link className="button" href="/">Go to my family’s recipes</Link></div>
    </FrontDoor>
  );
}
