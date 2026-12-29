/**
 * Compute a PDF annotation selection. Shift-click toggles an item; a normal
 * click selects one item, while dragging an already-selected item preserves
 * its current group so the group can be moved together.
 */
export function nextPDFMarkSelection(
  current: readonly string[],
  id: string | null,
  additive = false,
  preserveExisting = false
): string[] {
  if (!id) return [];
  if (additive) {
    return current.includes(id) ? current.filter(item => item !== id) : [...current, id];
  }
  if (preserveExisting && current.includes(id)) return [...current];
  return [id];
}
