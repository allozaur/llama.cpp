import type { HfModelInfo } from '@ggml-org/llama-ui/chat/types/index.ts';
import { rankByPopularity } from '@ggml-org/llama-ui/chat/utils/index.ts';
import { expect, it } from 'vitest';

function repo(id: string, trendingScore: number, likes: number, downloads: number): HfModelInfo {
	return {
		_id: id,
		downloads,
		id,
		library_name: null,
		likes,
		modelId: id,
		pipeline_tag: null,
		private: false,
		tags: [],
		trendingScore
	};
}

it('puts the repo that leads on trend, likes and downloads first', () => {
	const ranked = rankByPopularity([
		repo('org/quiet', 0, 3, 900),
		repo('org/leader', 500, 2000, 9_000_000),
		repo('org/steady', 20, 6000, 8_000_000)
	]);

	expect(ranked.map((model) => model.id)).toEqual(['org/leader', 'org/steady', 'org/quiet']);
});

it('does not let one metric outweigh the other two', () => {
	// a brand new repo trends hardest, but nobody has liked or downloaded it yet
	const ranked = rankByPopularity([
		repo('org/spike', 900, 1, 10),
		repo('org/established', 300, 5000, 4_000_000),
		repo('org/known', 100, 900, 1_000_000)
	]);

	expect(ranked[0].id).toBe('org/established');
});

it('lists a repo once when several searches returned it', () => {
	const ranked = rankByPopularity([
		repo('org/a', 1, 1, 1),
		repo('org/b', 2, 2, 2),
		repo('org/a', 1, 1, 1)
	]);

	expect(ranked.map((model) => model.id)).toEqual(['org/b', 'org/a']);
});
