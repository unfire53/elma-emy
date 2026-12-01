/** Domain-root development and repository-subpath GitHub Pages share one URL policy. */
export function sitePath(path: string): string {
  return `${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`;
}
