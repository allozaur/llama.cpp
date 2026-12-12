/**
 * What the Models page saves per model: the load arguments, the sampling parameters and the
 * rest of its configuration pane. Kept free of store imports, so the chat store can read it.
 */

import {
	MODEL_OVERRIDES_LOCALSTORAGE_KEY,
	MODEL_SAMPLING_FIELDS
} from '#lib/chat/constants/index.ts';

/** Load parameters a model can override before it is loaded. */
export interface ModelLoadOverride {
	batchSize?: number;
	contextLength?: number;
	cpuThreads?: number;
	flashAttention?: boolean;
	gpuOffload?: number;
	keepInMemory?: boolean;
	speculativeDecoding?: string;
	ubatchSize?: number;
	useMmap?: boolean;
}

export type ModelSamplingValue = boolean | number | string;

/**
 * Sampling parameters a model is given, by the request parameter's name. One that is absent
 * is not sent, so the server's default stays in charge.
 */
export type ModelSamplingOverride = Record<string, ModelSamplingValue>;

export interface ModelOverride {
	load?: ModelLoadOverride;
	sampling?: ModelSamplingOverride;
	stopStrings?: string[];
	structuredOutput?: { enabled: boolean; schema: string };
}

export type ModelOverrideMap = Record<string, ModelOverride>;

/** True when the user saved anything for this model. */
export function isCustomized(override?: ModelOverride): boolean {
	return override !== undefined && Object.keys(override).length > 0;
}

/**
 * The sampling parameters saved for a model, ready to go on a request: only the ones the
 * Models page offers, and only those that were given a value.
 */
export function samplingOptionsFor(modelId: string | null | undefined): ModelSamplingOverride {
	const saved = (modelId && loadOverrides()[modelId]?.sampling) || {};

	return Object.fromEntries(
		MODEL_SAMPLING_FIELDS.filter(({ key }) => saved[key] !== undefined && saved[key] !== '').map(
			({ key }) => [key, saved[key]]
		)
	);
}

export function loadOverrides(): ModelOverrideMap {
	try {
		const raw = localStorage.getItem(MODEL_OVERRIDES_LOCALSTORAGE_KEY);

		if (!raw) return {};

		const parsed = JSON.parse(raw) as unknown;

		return parsed && typeof parsed === 'object' ? (parsed as ModelOverrideMap) : {};
	} catch {
		return {};
	}
}

export function saveOverrides(overrides: ModelOverrideMap): void {
	try {
		localStorage.setItem(MODEL_OVERRIDES_LOCALSTORAGE_KEY, JSON.stringify(overrides));
	} catch {
		console.warn('[ModelsManager] Failed to persist model overrides');
	}
}

/** One `name = value` line of a preset; section headers and blank lines do not match. */
const PRESET_ASSIGNMENT = /^\s*([\w-]+)\s*=\s*(.*?)\s*$/;

/** The options of a model's preset, by name, as the router reports them in INI text. */
export function presetOptions(preset: string | undefined): Map<string, string> {
	const options = new Map<string, string>();

	for (const line of preset?.split('\n') ?? []) {
		const [, name, value] = PRESET_ASSIGNMENT.exec(line) ?? [];

		if (name) options.set(name, value);
	}

	return options;
}

/** What llama-server takes as `options` on POST /models/load, by the names its presets use. */
export type ModelLoadOptions = Record<string, ModelSamplingValue>;

/** The preset names of the load options, and the values the form's switches stand for. */
const LOAD_OPTION = {
	BATCH_SIZE: 'batch-size',
	CONTEXT_LENGTH: 'ctx-size',
	FLASH_ATTENTION: 'flash-attn',
	FLASH_ATTENTION_ON: 'on',
	GPU_LAYERS: 'n-gpu-layers',
	KV_OFFLOAD: 'kv-offload',
	LOAD_MODE: 'load-mode',
	LOAD_MODE_NO_MMAP: 'none',
	THREADS: 'threads',
	UBATCH_SIZE: 'ubatch-size'
} as const;

/**
 * The options a model's saved load settings become for one load. One the server's own
 * configuration already sets (its preset) is left out: the server refuses to change it.
 */
export function loadOptionsFor(override?: ModelOverride, preset?: string): ModelLoadOptions {
	const load = override?.load;

	if (!load) return {};

	const options: ModelLoadOptions = {};

	if (load.contextLength) options[LOAD_OPTION.CONTEXT_LENGTH] = load.contextLength;

	if (load.gpuOffload !== undefined) options[LOAD_OPTION.GPU_LAYERS] = load.gpuOffload;

	if (load.cpuThreads) options[LOAD_OPTION.THREADS] = load.cpuThreads;

	if (load.batchSize) options[LOAD_OPTION.BATCH_SIZE] = load.batchSize;

	if (load.ubatchSize) options[LOAD_OPTION.UBATCH_SIZE] = load.ubatchSize;

	if (load.flashAttention) options[LOAD_OPTION.FLASH_ATTENTION] = LOAD_OPTION.FLASH_ATTENTION_ON;

	if (load.useMmap === false) options[LOAD_OPTION.LOAD_MODE] = LOAD_OPTION.LOAD_MODE_NO_MMAP;

	if (load.keepInMemory === false) options[LOAD_OPTION.KV_OFFLOAD] = false;

	const fixed = presetOptions(preset);

	return Object.fromEntries(Object.entries(options).filter(([name]) => !fixed.has(name)));
}
