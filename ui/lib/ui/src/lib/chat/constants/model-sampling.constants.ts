import { SETTINGS_KEYS } from '#lib/chat/constants/settings-keys.constants.ts';
import { SettingsFieldType } from '#lib/chat/enums/index.ts';
import type { SettingsFieldConfig } from '#lib/chat/types/index.ts';

/**
 * The sampling parameters a model can be given on the Models page, in the groups its
 * Inference tab lists them. The key is the request parameter's own name; a field left empty
 * sends nothing, so the server's default for the model applies.
 */
export const MODEL_SAMPLING_FIELD_GROUPS: { fields: SettingsFieldConfig[]; title: string }[] = [
	{
		fields: [
			{
				help: 'Controls the randomness of the generated text by affecting the probability distribution of the output tokens. Higher = more random, lower = more focused.',
				key: SETTINGS_KEYS.TEMPERATURE,
				label: 'Temperature',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'Addon for the temperature sampler. The added value to the range of dynamic temperature, which adjusts probabilities by entropy of tokens.',
				key: SETTINGS_KEYS.DYNATEMP_RANGE,
				label: 'Dynamic temperature range',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'Addon for the temperature sampler. Smoothes out the probability redistribution based on the most probable token.',
				key: SETTINGS_KEYS.DYNATEMP_EXPONENT,
				label: 'Dynamic temperature exponent',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'Keeps only k top tokens.',
				key: SETTINGS_KEYS.TOP_K,
				label: 'Top K',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'Limits tokens to those that together have a cumulative probability of at least p',
				key: SETTINGS_KEYS.TOP_P,
				label: 'Top P',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'Limits tokens based on the minimum probability for a token to be considered, relative to the probability of the most likely token.',
				key: SETTINGS_KEYS.MIN_P,
				label: 'Min P',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'XTC sampler cuts out top tokens; this parameter controls the chance of cutting tokens at all. 0 disables XTC.',
				key: SETTINGS_KEYS.XTC_PROBABILITY,
				label: 'XTC probability',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'XTC sampler cuts out top tokens; this parameter controls the token probability that is required to cut that token.',
				key: SETTINGS_KEYS.XTC_THRESHOLD,
				label: 'XTC threshold',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'Sorts and limits tokens based on the difference between log-probability and entropy.',
				key: SETTINGS_KEYS.TYP_P,
				label: 'Typical P',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'The maximum number of token per output. Use -1 for infinite (no limit).',
				key: SETTINGS_KEYS.MAX_TOKENS,
				label: 'Max tokens',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'The order at which samplers are applied, in simplified way. Default is "top_k;typ_p;top_p;min_p;temperature": top_k->typ_p->top_p->min_p->temperature',
				key: SETTINGS_KEYS.SAMPLERS,
				label: 'Samplers',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'Enable backend-based samplers. When enabled, supported samplers run on the accelerator backend for faster sampling.',
				key: SETTINGS_KEYS.BACKEND_SAMPLING,
				label: 'Backend sampling',
				type: SettingsFieldType.CHECKBOX
			}
		],
		title: 'Sampling'
	},
	{
		fields: [
			{
				help: 'Last n tokens to consider for penalizing repetition',
				key: SETTINGS_KEYS.REPEAT_LAST_N,
				label: 'Repeat last N',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'Controls the repetition of token sequences in the generated text',
				key: SETTINGS_KEYS.REPEAT_PENALTY,
				label: 'Repeat penalty',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'Limits tokens based on whether they appear in the output or not.',
				key: SETTINGS_KEYS.PRESENCE_PENALTY,
				label: 'Presence penalty',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'Limits tokens based on how often they appear in the output.',
				key: SETTINGS_KEYS.FREQUENCY_PENALTY,
				label: 'Frequency penalty',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'DRY sampling reduces repetition in generated text even across long contexts. This parameter sets the DRY sampling multiplier.',
				key: SETTINGS_KEYS.DRY_MULTIPLIER,
				label: 'DRY multiplier',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'DRY sampling reduces repetition in generated text even across long contexts. This parameter sets the DRY sampling base value.',
				key: SETTINGS_KEYS.DRY_BASE,
				label: 'DRY base',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'DRY sampling reduces repetition in generated text even across long contexts. This parameter sets the allowed length for DRY sampling.',
				key: SETTINGS_KEYS.DRY_ALLOWED_LENGTH,
				label: 'DRY allowed length',
				type: SettingsFieldType.INPUT
			},
			{
				help: 'DRY sampling reduces repetition in generated text even across long contexts. This parameter sets DRY penalty for the last n tokens.',
				key: SETTINGS_KEYS.DRY_PENALTY_LAST_N,
				label: 'DRY penalty last N',
				type: SettingsFieldType.INPUT
			}
		],
		title: 'Penalties'
	}
];

export const MODEL_SAMPLING_FIELDS: SettingsFieldConfig[] = MODEL_SAMPLING_FIELD_GROUPS.flatMap(
	(group) => group.fields
);
