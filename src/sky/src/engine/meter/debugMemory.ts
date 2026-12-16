// The renderer's memory counts for the leak check of criterion 9 (spec F001; plan 1.2, T50): with `?debug`
// the page gets `atlasMemory()`, which returns how many geometries and textures the renderer holds now.
// The tester reads it before and after 100 flights. Nothing else changes with the flag.

/** What three's renderer tells of its memory; only the counts are read. */
interface MemoryInfo {
  readonly info: { readonly memory: { readonly geometries: number; readonly textures: number } };
}

type MemoryCounts = { geometries: number; textures: number };

/** Puts `atlasMemory` on the page with `?debug`; returns the reader it put there, or null. */
export function exposeMemory(
  renderer: MemoryInfo,
  search: string,
  page: object = window,
): (() => MemoryCounts) | null {
  if (!new URLSearchParams(search).has('debug')) return null;
  const read = (): MemoryCounts => ({
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
  });
  Object.defineProperty(page, 'atlasMemory', { value: read, configurable: true });
  return read;
}
