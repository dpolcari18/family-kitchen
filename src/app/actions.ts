"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { formatDay } from "@/lib/dates";
import { MAX_PHOTO_BYTES } from "@/lib/photo-limits";
import { stripJpegMetadata } from "@/lib/jpeg";
import { auth } from "@/server/auth";
import { AppError, type Problem } from "@/server/dal/errors";
import * as families from "@/server/dal/families";
import * as groceries from "@/server/dal/grocery-list";
import * as people from "@/server/dal/people";
import * as recipes from "@/server/dal/recipes";
import { startDevSession } from "@/server/dev-sign-in";
import { env } from "@/server/env";
import { INVITE_COOKIE } from "@/server/invite-token";
import { devSignInEnabled } from "@/server/sign-in-methods";

// Anyone can call these directly, not just our buttons. Permission checks are
// in the data access layer; this file checks the shape of what was sent.

export type FormState = { error?: string; fields?: Record<string, string>; done?: string };

const MESSAGES: Record<Problem, string> = {
  not_found: "Sorry, that is no longer available. Please go back and try again.",
  last_owner: "You are the only organizer of a family. Make someone else an organizer first, then try again.",
  invite_invalid: "This invitation has expired or was already used. Please ask for a new one.",
  photo_exists: "This recipe already has a photo. Delete that one first, then add the new one.",
};

/** Run something, turning expected problems into a message for the person. */
async function attempt<T>(work: () => Promise<T>): Promise<{ ok: T } | { error: string }> {
  try {
    return { ok: await work() };
  } catch (error) {
    if (error instanceof AppError) return { error: MESSAGES[error.problem] };
    throw error;
  }
}

const id = z.uuid();
const text = (max: number) => z.string().trim().max(max, `Please keep this under ${max} characters.`)
  .transform((value) => value.replace(/\r\n/g, "\n"));
const required = (message: string, max: number) => text(max).pipe(z.string().min(1, message));

function fieldErrors(error: z.ZodError): FormState {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[String(issue.path[0])] ??= issue.message;
  return { error: "Please check the highlighted boxes.", fields };
}

/* ---------- Signing in and out ---------- */

/** Keeps a working invitation link for an hour, so /join can offer it after signing in. */
async function rememberInvite(inviteToken: string | null) {
  const invited = inviteToken !== null && (await families.previewInvite(inviteToken)) !== null;
  if (invited) {
    (await cookies()).set(INVITE_COOKIE, inviteToken, {
      httpOnly: true, sameSite: "lax", secure: env("BETTER_AUTH_URL").startsWith("https:"), maxAge: 60 * 60, path: "/",
    });
  }
  return invited;
}

export async function continueWithGoogle(inviteToken: string | null) {
  const invited = await rememberInvite(inviteToken);
  const { url } = await auth().api.signInSocial({
    body: { provider: "google", callbackURL: invited ? "/join" : "/" },
    headers: await headers(),
  });
  if (!url) throw new Error("Google sign-in is unavailable");
  redirect(url);
}

const devChoice = z.union([
  z.object({ userId: id }),
  z.object({ firstName: required("Please type a first name.", 60) }),
]);

/** Only on this computer: see src/server/sign-in-methods.ts. */
export async function signInForDev(inviteToken: string | null, form: FormData) {
  if (!devSignInEnabled()) notFound();
  const userId = form.get("userId");
  const parsed = devChoice.safeParse(userId ? { userId } : { firstName: form.get("firstName") ?? "" });
  if (!parsed.success) redirect("/sign-in?error=dev");
  const invited = await rememberInvite(inviteToken);
  const cookie = await startDevSession(parsed.data);
  (await cookies()).set(cookie.name, cookie.value, cookie.options);
  redirect(invited ? "/join" : "/");
}

export async function signOut() {
  await auth().api.signOut({ headers: await headers() });
  redirect("/sign-in");
}

/* ---------- Families ---------- */

const familyName = z.object({ name: required("Please give your family a name.", 80) });

export async function createFamily(_: FormState, form: FormData): Promise<FormState> {
  const parsed = familyName.safeParse({ name: form.get("name") });
  if (!parsed.success) return fieldErrors(parsed.error);
  redirect(`/families/${await families.createFamily(parsed.data.name)}`);
}

export async function renameFamily(familyId: string, _: FormState, form: FormData): Promise<FormState> {
  const parsed = familyName.safeParse({ name: form.get("name") });
  if (!parsed.success) return fieldErrors(parsed.error);
  const result = await attempt(() => families.renameFamily(id.parse(familyId), parsed.data.name));
  if ("error" in result) return result;
  revalidatePath("/", "layout");
  return { done: "Name saved." };
}

export async function acceptInvite(token: string, _: FormState): Promise<FormState> {
  void _;
  const result = await attempt(() => families.acceptInvite(token));
  if ("error" in result) return result;
  (await cookies()).delete(INVITE_COOKIE);
  redirect(`/families/${result.ok}`);
}

export async function createInvite(familyId: string, _: FormState): Promise<FormState & { link?: string }> {
  void _;
  const result = await attempt(() => families.createInvite(id.parse(familyId)));
  if ("error" in result) return result;
  revalidatePath(`/families/${familyId}/members`);
  return { link: new URL(`/invite/${result.ok}`, env("BETTER_AUTH_URL")).href };
}

export async function cancelInvite(familyId: string, inviteId: string): Promise<FormState> {
  const result = await attempt(() => families.cancelInvite(id.parse(familyId), id.parse(inviteId)));
  revalidatePath(`/families/${familyId}/members`);
  return "error" in result ? result : {};
}

export async function makeOwner(familyId: string, userId: string): Promise<FormState> {
  const result = await attempt(() => families.makeOwner(id.parse(familyId), id.parse(userId)));
  revalidatePath(`/families/${familyId}/members`);
  return "error" in result ? result : {};
}

export async function removeMember(familyId: string, userId: string): Promise<FormState> {
  const result = await attempt(() => families.removeMember(id.parse(familyId), id.parse(userId)));
  revalidatePath(`/families/${familyId}/members`);
  return "error" in result ? result : {};
}

export async function leaveFamily(familyId: string): Promise<FormState> {
  const result = await attempt(() => families.leaveFamily(id.parse(familyId)));
  if ("error" in result) return result;
  redirect("/");
}

/* ---------- Recipes ---------- */

const recipe = z.object({
  title: required("Please give the recipe a name.", 120),
  ingredients: required("Please add at least one ingredient.", 10_000),
  steps: required("Please add at least one step.", 20_000),
  description: text(1000),
  servings: text(40),
  totalTime: text(40),
  familyIds: z.array(id).max(50),
});

/** Saves a new recipe, or changes an existing one when recipeId is given. */
export async function saveRecipe(
  recipeId: string | null, _: FormState, form: FormData,
): Promise<FormState & { savedId?: string }> {
  const parsed = recipe.safeParse({
    ...Object.fromEntries(["title", "ingredients", "steps", "description", "servings", "totalTime"]
      .map((name) => [name, form.get(name) ?? ""])),
    familyIds: form.getAll("familyIds"),
  });
  if (!parsed.success) return fieldErrors(parsed.error);
  const result = await attempt(async () => {
    if (!recipeId) return recipes.createRecipe(parsed.data);
    await recipes.updateRecipe(id.parse(recipeId), parsed.data);
    return recipeId;
  });
  if ("error" in result) return result;
  revalidatePath("/", "layout");
  return { savedId: result.ok };
}

export async function deleteRecipe(recipeId: string): Promise<FormState> {
  const result = await attempt(() => recipes.deleteRecipe(id.parse(recipeId)));
  if ("error" in result) return result;
  redirect("/my-recipes");
}

export async function removeFromFamily(recipeId: string, familyId: string): Promise<FormState> {
  const result = await attempt(() => recipes.removeFromFamily(id.parse(recipeId), id.parse(familyId)));
  if ("error" in result) return result;
  redirect(`/families/${familyId}`);
}

export async function setFavorite(recipeId: string, favorite: boolean) {
  await attempt(() => recipes.setFavorite(id.parse(recipeId), favorite === true));
  revalidatePath(`/recipes/${recipeId}`);
}

export async function setOnGroceryList(recipeId: string, on: boolean) {
  await attempt(() => groceries.setOnGroceryList(id.parse(recipeId), on === true));
  revalidatePath("/", "layout");
}

export async function clearGroceryList(): Promise<FormState> {
  await groceries.clearGroceryList();
  revalidatePath("/", "layout");
  return {};
}

// A calendar day from the person's own device, so "today" matches their clock.
// Allow one day ahead of the server for people east of it.
const usedOn = z.iso.date("Please choose a day.").refine((day) => {
  const latest = new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return day >= "1900-01-01" && day <= latest;
}, "Please choose a day that has already happened.");

export async function markUsed(recipeId: string, _: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ day: usedOn }).safeParse({ day: form.get("day") });
  if (!parsed.success) return fieldErrors(parsed.error);
  const result = await attempt(() => recipes.setLastUsed(id.parse(recipeId), parsed.data.day));
  if ("error" in result) return result;
  revalidatePath("/", "layout");
  return { done: `Saved. Last made ${formatDay(parsed.data.day)}.` };
}

/* ---------- Recipe photo ---------- */

// The browser shrinks photos and turns them into JPEGs before sending them
// (see components/photo-upload.tsx), so anything else was not sent by our form.
export async function addPhoto(recipeId: string, _: FormState, form: FormData): Promise<FormState> {
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "Please choose a photo." };
  if (file.size > MAX_PHOTO_BYTES) return { error: "That photo is too large. Please choose a smaller one." };
  const jpeg = stripJpegMetadata(new Uint8Array(await file.arrayBuffer()));
  if (!jpeg) return { error: "Sorry, that photo couldn’t be read. Please try a different one." };
  const result = await attempt(() => recipes.addPhoto(id.parse(recipeId), jpeg));
  if ("error" in result) return result;
  revalidatePath(`/recipes/${recipeId}`);
  return { done: "Photo added." };
}

export async function removePhoto(recipeId: string): Promise<FormState> {
  const result = await attempt(() => recipes.removePhoto(id.parse(recipeId)));
  if ("error" in result) return result;
  revalidatePath(`/recipes/${recipeId}`);
  return { done: "Photo deleted." };
}

/* ---------- My account ---------- */

const personName = z.object({
  firstName: required("Please enter your first name.", 60),
  lastName: text(60),
});

export async function renameMe(_: FormState, form: FormData): Promise<FormState> {
  const parsed = personName.safeParse({ firstName: form.get("firstName"), lastName: form.get("lastName") });
  if (!parsed.success) return fieldErrors(parsed.error);
  await people.renameMe(parsed.data.firstName, parsed.data.lastName);
  revalidatePath("/", "layout");
  return { done: "Name saved." };
}

export async function deleteMyAccount(): Promise<FormState> {
  const result = await attempt(() => people.deleteMyAccount());
  if ("error" in result) return result;
  const jar = await cookies();
  for (const { name } of jar.getAll()) if (name.includes("better-auth")) jar.delete({ name, path: "/", secure: name.startsWith("__Secure-") });
  redirect("/sign-in?goodbye=1");
}
