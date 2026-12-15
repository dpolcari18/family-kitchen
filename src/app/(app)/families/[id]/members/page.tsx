import type { Metadata } from "next";
import Link from "next/link";
import { cancelInvite, leaveFamily, makeOwner, removeMember } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { InvitePanel } from "@/components/invite-panel";
import { RenameFamilyForm } from "@/components/name-forms";
import { getFamily, listMembers, listOpenInvites } from "@/server/dal/families";
import { orNotFound } from "@/server/page";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "People" };

const day = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" });

export default async function MembersPage({ params }: PageProps<"/families/[id]/members">) {
  const { id } = await params;
  const me = await requireUser();
  const family = await orNotFound(getFamily(id));
  const isOwner = family.role === "owner";
  const [members, invites] = await Promise.all([
    orNotFound(listMembers(id)), isOwner ? orNotFound(listOpenInvites(id)) : []]);
  const alone = members.length === 1;
  return (
    <>
      <div>
        <Link className="link inline-block py-2" href={`/families/${id}`}>Back to {family.name}</Link>
        <h1 className="mt-2 break-words">People in {family.name}</h1>
      </div>
      <ul className="border-t-2 border-rule">
        {members.map((person) => (
          <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-rule py-4">
            <div>
              <Link className="link inline-block py-1 text-xl font-semibold" href={`/people/${person.id}`}>
                {`${person.firstName} ${person.lastName}`.trim()}</Link>
              <span className="text-soft">
                {person.id === me.id && " (you)"}{person.role === "owner" && " · Organizer"}</span>
            </div>
            {isOwner && person.role === "member" && (
              <div className="flex flex-wrap gap-3">
                <ConfirmButton label="Make organizer" className="button-plain" confirm="Yes, make organizer"
                  question={`Make ${person.firstName} an organizer?`}
                  detail="Organizers can invite and remove people. You can’t undo this yourself."
                  action={makeOwner.bind(null, id, person.id)} />
                <ConfirmButton label="Remove" confirm="Yes, remove" question={`Remove ${person.firstName} from ${family.name}?`}
                  detail={`They will no longer see this family’s recipes, and the family will no longer see ${person.firstName}’s.`}
                  action={removeMember.bind(null, id, person.id)} />
              </div>
            )}
          </li>
        ))}
      </ul>

      {isOwner && (
        <>
          <section className="grid gap-4">
            <h2>Invite someone</h2>
            <InvitePanel familyId={id} />
            {invites.length > 0 && (
              <>
                <h3 className="mt-4 text-xl">Waiting to be used</h3>
                <ul className="border-t-2 border-rule">
                  {invites.map((invite) => (
                    <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-rule py-4">
                      <span>Made by {invite.invitedBy}. Works until {day.format(invite.expiresAt)}.</span>
                      <ConfirmButton label="Cancel link" confirm="Yes, cancel it" question="Cancel this invitation?"
                        detail="The link will stop working straight away." action={cancelInvite.bind(null, id, invite.id)} />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          <section className="grid gap-4"><h2>Change the family name</h2><RenameFamilyForm familyId={id} name={family.name} /></section>
        </>
      )}
      <section className="grid justify-items-start gap-4">
        <h2>Leave this family</h2>
        <ConfirmButton label={`Leave ${family.name}`} confirm="Yes, leave" question={`Leave ${family.name}?`}
          detail={alone ? "You are the last person here, so the family will be deleted. You keep your own recipes."
            : "You will no longer see each other’s recipes here. You keep your own, and you would need a new invitation to come back."}
          action={leaveFamily.bind(null, id)} />
      </section>
    </>
  );
}
