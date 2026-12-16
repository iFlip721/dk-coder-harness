/** Shared provider display order for the composer and command model pickers. */

/**
 * Copy the provider groups in catalog order.
 * @param groups - Provider groups in catalog order.
 * @returns a copy; model order within each group is unchanged.
 */
export function orderModelProviders<T extends { readonly id: string }>(groups: readonly T[]): T[] {
  return [...groups]
}
