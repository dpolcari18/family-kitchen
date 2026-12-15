import "server-only";
import { notFound } from "next/navigation";
import { AppError } from "@/server/dal/errors";

/** In a page: show "not found" for anything missing or not permitted. */
export async function orNotFound<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof AppError) notFound();
    throw error;
  }
}
