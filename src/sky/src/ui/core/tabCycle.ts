// Where Tab goes in a window that keeps it (the card): around its own buttons and the buttons of the line of
// messages that floats over it, which belong to the window while it is open (spec F002 1.2, clarification 24;
// BUG-025). Pure: the items in the order Tab walks them, the one that has the focus now.

/**
 * What to focus instead of the browser's own step, or `null` to let the browser step.
 * @param items the window's buttons, then the line's
 * @param focus what has the focus now; the window itself, or anything outside the items, counts as outside
 */
export function tabCycle<T>(items: readonly T[], focus: T | null, back: boolean): T | null {
  const first = items[0];
  const last = items.at(-1);
  if (first === undefined || last === undefined) return null;
  const at = focus === null ? -1 : items.indexOf(focus);
  if (at < 0) return back ? last : first;
  if (back) return at === 0 ? last : (items[at - 1] ?? null);
  return at === items.length - 1 ? first : (items[at + 1] ?? null);
}
