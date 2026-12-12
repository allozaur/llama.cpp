// Guards what the Models page's configuration pane saves per model and sends on load: the
// arguments a load override becomes, and the saved overrides surviving a reload.

import {
	isCustomized,
	loadOptionsFor,
	loadOverrides,
	type ModelOverrideMap,
	presetContextLength,
	saveOverrides
} from '@ggml-org/llama-ui/chat/components/app/models/ModelsManager/utils.ts';
import { MODEL_OVERRIDES_LOCALSTORAGE_KEY } from '@ggml-org/llama-ui/chat/constants/index.ts';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

// the node env has no DOM: a minimal localStorage backed by a Map
beforeAll(() => {
	const store = new Map<string, string>();
	const polyfill: Storage = {
		clear: () => store.clear(),
		getItem: (key) => (store.has(key) ? store.get(key)! : null),
		key: (index) => Array.from(store.keys())[index] ?? null,
		get length() {
			return store.size;
		},
		removeItem: (key) => {
			store.delete(key);
		},
		setItem: (key, value) => {
			store.set(key, String(value));
		}
	};

	(globalThis as unknown as { localStorage: Storage }).localStorage = polyfill;
});

beforeEach(() => {
	localStorage.clear();
});

describe('loadOptionsFor', () => {
	it('sends nothing for a model with no load settings', () => {
		expect(loadOptionsFor()).toEqual({});
		expect(loadOptionsFor({ sampling: { temperature: 0.2 } })).toEqual({});
		expect(loadOptionsFor({ load: {} })).toEqual({});
	});

	it('turns each load setting into the option llama-server names it by', () => {
		expect(
			loadOptionsFor({
				load: {
					batchSize: 512,
					contextLength: 8192,
					cpuThreads: 6,
					flashAttention: true,
					gpuOffload: 0,
					keepInMemory: false,
					ubatchSize: 128,
					useMmap: false
				}
			})
		).toEqual({
			'batch-size': 512,
			'ctx-size': 8192,
			'flash-attn': 'on',
			'kv-offload': false,
			'load-mode': 'none',
			'n-gpu-layers': 0,
			threads: 6,
			'ubatch-size': 128
		});
	});

	it('leaves the switches at their defaults out', () => {
		expect(
			loadOptionsFor({ load: { flashAttention: false, keepInMemory: true, useMmap: true } })
		).toEqual({});
	});

	it("leaves out what the server's preset already sets, which it would refuse", () => {
		expect(
			loadOptionsFor(
				{ load: { contextLength: 8192, cpuThreads: 6 } },
				'[org/Model-GGUF:Q4_K_M]\nctx-size = 65536\n'
			)
		).toEqual({ threads: 6 });
	});
});

describe('model overrides', () => {
	it('count as customized only when something was saved', () => {
		expect(isCustomized()).toBe(false);
		expect(isCustomized({})).toBe(false);
		expect(isCustomized({ stopStrings: ['END'] })).toBe(true);
	});

	it('are read back as they were saved', () => {
		const overrides: ModelOverrideMap = {
			'org/Model-GGUF:Q4_K_M': { load: { contextLength: 4096 }, sampling: { topK: 40 } }
		};

		saveOverrides(overrides);

		expect(localStorage.getItem(MODEL_OVERRIDES_LOCALSTORAGE_KEY)).not.toBeNull();
		expect(loadOverrides()).toEqual(overrides);
	});

	it('start empty when nothing, or something unreadable, is stored', () => {
		expect(loadOverrides()).toEqual({});

		localStorage.setItem(MODEL_OVERRIDES_LOCALSTORAGE_KEY, '{not json');

		expect(loadOverrides()).toEqual({});
	});
});

describe('a context length the server fixes', () => {
	const preset = '[org/Model-GGUF:Q4_K_M]\nagent = 1\nctx-size = 65536\nubatch-size = 2048\n';

	it('is read from the preset the router reports', () => {
		expect(presetContextLength(preset)).toBe(65536);
	});

	it('is absent when the preset names none, so the pane may override it', () => {
		expect(presetContextLength('[org/Model-GGUF:Q4_K_M]\nagent = 1\n')).toBeNull();
		expect(presetContextLength('ctx-size = 0\n')).toBeNull();
		expect(presetContextLength(undefined)).toBeNull();
	});
});
