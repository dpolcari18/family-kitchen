import { removePhoto } from "@/app/actions";
import { ConfirmButton } from "./confirm-button";
import { PhotoUpload } from "./photo-upload";

/** The recipe's one photo. Its author can add one, or delete it to make room for another. */
export function RecipePhoto({ recipeId, title, photo, isMine }: {
  recipeId: string; title: string; photo: string | null; isMine: boolean;
}) {
  if (!photo) return isMine ? <PhotoUpload recipeId={recipeId} /> : null;
  return (
    <figure className="grid justify-items-start gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element -- private photo, served by our own route */}
      <img src={`/recipes/${recipeId}/photo?v=${photo}`} alt={`Photo of ${title}`}
        className="h-auto max-h-[70vh] w-auto max-w-full rounded-xl border-2 border-rule" />
      {isMine && (
        <figcaption className="flex flex-wrap items-center gap-3">
          <ConfirmButton label="Delete photo" confirm="Yes, delete it" className="button-plain"
            question="Delete this photo?"
            detail="It will be gone for everyone. You can add a different photo afterwards."
            action={removePhoto.bind(null, recipeId)} />
          <span className="text-soft">To use a different photo, delete this one first.</span>
        </figcaption>
      )}
    </figure>
  );
}
