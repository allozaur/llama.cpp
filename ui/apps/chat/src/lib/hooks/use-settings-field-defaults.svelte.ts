import { SettingsFieldType } from '#lib/enums/settings.enums.ts';
import { modelsStore, serverStore } from '#lib/stores/index.ts';
import { normalizeFloatingPoint } from '#lib/utils/precision.ts';

/**
 * What the settings fields share on a desktop and a phone: the server's defaults for the loaded
 * model, whether a value differs from them, and which fields another setting locks.
 */
export function useSettingsFieldDefaults(getConfig: () => SettingsConfigType) {
	const serverDefaults = $derived.by(() => {
		void modelsStore.props.cacheVersion;

		if (serverStore.isRouterMode) {
			const modelName = modelsStore.selectedModelName;

			if (modelName) {
				const modelProps = modelsStore.props.getModelProps(modelName);

				return (modelProps?.default_generation_settings?.params ?? {}) as Record<string, unknown>;
			}
		}

		return (serverStore.defaultParams ?? {}) as Record<string, unknown>;
	});

	return {
		/** A value set apart from the server's default for the loaded model. */
		isCustom(field: Pick<SettingsFieldConfig, 'key' | 'type'>): boolean {
			const serverDefault = serverDefaults[field.key];
			const value = getConfig()[field.key];

			if (serverDefault == null || value === '' || value === undefined) return false;

			if (field.type === SettingsFieldType.SELECT) return value !== serverDefault;

			const numeric = parseFloat(String(value));

			return (
				(isNaN(numeric) ? String(value) : normalizeFloatingPoint(numeric)) !==
				normalizeFloatingPoint(serverDefault)
			);
		},
		/** No field is locked by another any more; kept for the callers that ask. */
		isLocked(_key: string): boolean {
			return false;
		},
		get serverDefaults() {
			return serverDefaults;
		}
	};
}
