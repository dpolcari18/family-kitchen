import { AppError } from "@/server/dal/errors";
import { getPhotoKey } from "@/server/dal/recipes";
import { photoVersion, readPhoto } from "@/server/photos";

/**
 * A recipe's photo, for people who can see the recipe. The store is private,
 * so this is the only way to reach it.
 */
export async function GET(request: Request, ctx: RouteContext<"/recipes/[id]/photo">) {
  const { id } = await ctx.params;
  const key = await getPhotoKey(id).catch((error) => {
    if (error instanceof AppError) return null;
    throw error;
  });
  const stream = key && await readPhoto(key);
  if (!key || !stream) return new Response("Not found", { status: 404 });

  // Links carry the photo's version, so a link to this exact photo can be kept for good.
  // Never in a shared cache: the photo is private.
  const current = new URL(request.url).searchParams.get("v") === photoVersion(key);
  return new Response(stream, {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Disposition": "inline",
      "Cache-Control": current ? "private, max-age=31536000, immutable" : "private, no-cache",
    },
  });
}
