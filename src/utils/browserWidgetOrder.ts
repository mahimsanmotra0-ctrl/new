export function resolveOrderedIds(defaultIds: readonly string[], savedIds?: readonly string[] | null): string[] {
  if (!savedIds || savedIds.length === 0) {
    return [...defaultIds];
  }
  const defaultSet = new Set(defaultIds);
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const id of savedIds) {
    if (defaultSet.has(id) && !seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  for (const id of defaultIds) {
    if (!seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  return ordered;
}

export function resolveOrderedItems<T>(
  items: readonly T[],
  savedIds: readonly string[] | null | undefined,
  getId: (item: T) => string
): T[] {
  const map = new Map<string, T>();
  const defaultIds: string[] = [];
  for (const item of items) {
    const id = getId(item);
    defaultIds.push(id);
    map.set(id, item);
  }
  return resolveOrderedIds(defaultIds, savedIds)
    .map((id) => map.get(id))
    .filter((item): item is T => item !== undefined);
}

export function moveItemByDelta(
  currentOrder: readonly string[],
  id: string,
  delta: -1 | 1
): string[] {
  const index = currentOrder.indexOf(id);
  if (index === -1) return [...currentOrder];
  const nextIndex = index + delta;
  if (nextIndex < 0 || nextIndex >= currentOrder.length) {
    return [...currentOrder];
  }
  const next = [...currentOrder];
  const [moved] = next.splice(index, 1);
  next.splice(nextIndex, 0, moved);
  return next;
}

export function reorderItemToTarget(
  currentOrder: readonly string[],
  draggedId: string,
  targetId: string
): string[] {
  if (draggedId === targetId) return [...currentOrder];
  const fromIndex = currentOrder.indexOf(draggedId);
  const toIndex = currentOrder.indexOf(targetId);
  if (fromIndex === -1 || toIndex === -1) return [...currentOrder];
  const next = [...currentOrder];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
