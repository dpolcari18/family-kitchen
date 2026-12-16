"use client";
import { useActionState, useRef, useState, useTransition } from "react";
import { addPhoto } from "@/app/actions";
import { MAX_PHOTO_BYTES, PHOTO_LONG_SIDE } from "@/lib/photo-limits";

/**
 * Redraws the photo, smaller, as a JPEG. Phone photos are several megabytes and
 * carry where they were taken; the redrawn copy is a few hundred kilobytes and
 * carries nothing but the picture. Turned the right way up on the way.
 */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_LONG_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  context.fillStyle = "#fff"; // see-through parts of a PNG become white, not black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  if (!blob) throw new Error("No JPEG");
  return blob;
}

/** For the recipe's author, when it has no photo yet. */
export function PhotoUpload({ recipeId }: { recipeId: string }) {
  const [state, action] = useActionState(addPhoto.bind(null, recipeId), {});
  const [sending, startSending] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    const file = input.current?.files?.[0];
    if (!file) { setProblem("Please choose a photo."); return; }
    setProblem(null);
    setPreparing(true);
    let photo: Blob;
    try {
      photo = await shrink(file);
    } catch {
      setProblem("Sorry, that photo couldn’t be read. Please try a JPEG or PNG photo.");
      return;
    } finally {
      setPreparing(false);
    }
    if (photo.size > MAX_PHOTO_BYTES) { setProblem("That photo is too large. Please choose a smaller one."); return; }
    const form = new FormData();
    form.set("photo", photo, "photo.jpg");
    startSending(() => action(form));
  }

  const busy = preparing || sending;
  const error = problem ?? state.error;
  return (
    <form onSubmit={upload} className="grid max-w-xl gap-3">
      <div>
        <label className="label" htmlFor="photo">Add a photo</label>
        <p id="photo-hint" className="hint">One photo per recipe. Everyone who can see the recipe will see it.</p>
        {error && <p id="photo-error" role="alert" className="mb-2 font-semibold text-brick">{error}</p>}
        <input ref={input} id="photo" name="photo" type="file" accept="image/*" required
          className="field file:mr-4 file:rounded-md file:border-2 file:border-line file:bg-paper file:px-3 file:py-1 file:font-semibold"
          onChange={() => setProblem(null)}
          aria-describedby={error ? "photo-hint photo-error" : "photo-hint"} aria-invalid={error ? true : undefined} />
      </div>
      <div>
        <button type="submit" className="button" disabled={busy}>{busy ? "Uploading…" : "Upload photo"}</button>
      </div>
    </form>
  );
}
