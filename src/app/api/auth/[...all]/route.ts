import { auth } from "@/server/auth";

// Better Auth ships many endpoints (changing profile, linking accounts, ...).
// Only the ones this site uses are reachable.
const ALLOWED = {
  GET: new Set(["/api/auth/callback/google", "/api/auth/get-session"]),
  POST: new Set(["/api/auth/sign-out"]),
};

function handle(method: keyof typeof ALLOWED) {
  return (request: Request) =>
    ALLOWED[method].has(new URL(request.url).pathname)
      ? auth().handler(request)
      : new Response("Not found", { status: 404 });
}

export const GET = handle("GET");
export const POST = handle("POST");
