export interface SnakeRouteSortableStop {
  readonly id: string;
  readonly pickSequence: number | null;
  readonly canonicalAddress: string;
  readonly skuCode: string;
}

export function sortPickStopsBySnakeRoute<TStop extends SnakeRouteSortableStop>(
  stops: readonly TStop[],
): TStop[] {
  return [...stops].sort((left, right) => {
    const leftSequence = left.pickSequence ?? Number.MAX_SAFE_INTEGER;
    const rightSequence = right.pickSequence ?? Number.MAX_SAFE_INTEGER;
    if (leftSequence !== rightSequence) {
      return leftSequence - rightSequence;
    }

    const addressComparison = left.canonicalAddress.localeCompare(right.canonicalAddress);
    if (addressComparison !== 0) {
      return addressComparison;
    }

    const skuComparison = left.skuCode.localeCompare(right.skuCode);
    if (skuComparison !== 0) {
      return skuComparison;
    }

    return left.id.localeCompare(right.id);
  });
}
