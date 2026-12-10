/**
 * Both lists' items, one per id: `preferred`'s where both have one.
 *
 * @param base - Items kept where `preferred` lacks their id
 * @param preferred - Items that win
 * @returns The merged items, `base`'s order first
 */
export function mergeById<T extends { id: string }>(base: T[], preferred: T[]): T[] {
	const byId = new Map(base.map((item) => [item.id, item]));

	for (const item of preferred) byId.set(item.id, item);

	return [...byId.values()];
}
