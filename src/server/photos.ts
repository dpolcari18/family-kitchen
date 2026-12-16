import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, get, put } from "@vercel/blob";

// Recipe photos live in a private Vercel Blob store: nobody can open one
// without the token, which only the website has. Photos reach people through
// /recipes/[id]/photo, which checks they may see the recipe.
//
// Without a token, and only when not running on Vercel (this computer, the
// tests), photos are kept in .local/photos instead, or in LOCAL_PHOTO_DIR.

const KEY = /^recipes\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/;

function onDisk(): boolean {
  if (process.env.BLOB_READ_WRITE_TOKEN) return false;
  if (process.env.VERCEL) throw new Error("Missing setting: BLOB_READ_WRITE_TOKEN. See README.md.");
  return true;
}

function filePath(key: string) {
  if (!KEY.test(key)) throw new Error("Not a photo key.");
  return path.join(process.env.LOCAL_PHOTO_DIR || path.join(process.cwd(), ".local", "photos"), key);
}

/** A new, unguessable place for a recipe's photo. Same shape the database checks. */
export const newPhotoKey = (recipeId: string) => `recipes/${recipeId}/${randomUUID()}.jpg`;

/** The part of a key that changes with each new photo, for cache-busting links. */
export const photoVersion = (key: string) => key.slice(-40, -4);

export async function savePhoto(key: string, jpeg: Uint8Array) {
  if (onDisk()) {
    const file = filePath(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, jpeg);
    return;
  }
  await put(key, Buffer.from(jpeg), { access: "private", contentType: "image/jpeg", addRandomSuffix: false });
}

export async function readPhoto(key: string): Promise<ReadableStream<Uint8Array> | null> {
  if (onDisk()) {
    try {
      return new Blob([new Uint8Array(await readFile(filePath(key)))]).stream();
    } catch {
      return null;
    }
  }
  const found = await get(key, { access: "private" });
  return found?.statusCode === 200 ? found.stream : null;
}

/** Best effort: a file left behind is only wasted space, so never fail the person's action over it. */
export async function deletePhotos(keys: (string | null)[]) {
  const real = keys.filter((key): key is string => !!key && KEY.test(key));
  if (!real.length) return;
  try {
    if (onDisk()) await Promise.all(real.map((key) => rm(filePath(key), { force: true })));
    else await del(real);
  } catch {
    console.error(`Could not delete ${real.length} photo file(s).`);
  }
}
