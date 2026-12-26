// The single-file build supplies data URLs; the static site uses ordinary files.
const embedded: Record<string, string> = import.meta.env.GLITCHPIT_ASSETS ?? {};
export function asset(path: string) {
  return embedded[path] ?? path;
}
