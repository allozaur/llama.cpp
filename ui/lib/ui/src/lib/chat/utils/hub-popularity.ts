import type { HfModelInfo } from '#lib/chat/types/index.ts';

/** What makes a Hub repo popular, each read as "higher is better". */
const POPULARITY_METRICS: readonly ((model: HfModelInfo) => number)[] = [
	(model) => model.trendingScore ?? 0,
	(model) => model.likes ?? 0,
	(model) => model.downloads ?? 0
];

/**
 * Hub repos, each once, with the ones that are trending, liked and downloaded the most
 * first. A repo's place is the sum of its places in each of the three orders, so no
 * metric outweighs the others by its scale (downloads run in millions, likes in hundreds).
 */
export function rankByPopularity(models: HfModelInfo[]): HfModelInfo[] {
	const unique = [...new Map(models.map((model) => [model.id, model])).values()];
	const places = new Map<string, number>();

	for (const metric of POPULARITY_METRICS) {
		const ordered = [...unique].sort((a, b) => metric(b) - metric(a));

		let place = 0;

		ordered.forEach((model, index) => {
			// equal values share a place: the order they came in must not rank them
			if (index > 0 && metric(ordered[index - 1]) !== metric(model)) place = index;

			places.set(model.id, (places.get(model.id) ?? 0) + place);
		});
	}

	return unique.sort((a, b) => (places.get(a.id) ?? 0) - (places.get(b.id) ?? 0));
}
