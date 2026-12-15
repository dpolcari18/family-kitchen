import "server-only";

/** Read a required setting, failing loudly (by name only) if it is missing. */
export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing setting: ${name}. See README.md.`);
  return value;
}
