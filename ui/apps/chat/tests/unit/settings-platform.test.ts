import { SETTINGS_CHAT_SECTIONS, SETTINGS_KEYS } from '@ggml-org/llama-ui/chat/constants/index.ts';
import { SettingsPlatform } from '@ggml-org/llama-ui/chat/enums/index.ts';
import { isSettingShownOn } from '@ggml-org/llama-ui/chat/utils/index.ts';
import { describe, expect, it } from 'vitest';

const fields = SETTINGS_CHAT_SECTIONS.flatMap((section) => section.fields ?? []);

function shownKeys(isMobile: boolean, serverOffersAgent = true): string[] {
	return fields
		.filter((field) => isSettingShownOn(field, isMobile, serverOffersAgent))
		.map((field) => field.key);
}

describe('settings platform', () => {
	it('lists a setting without a platform everywhere', () => {
		expect(isSettingShownOn({}, true, false)).toBe(true);
		expect(isSettingShownOn({ platform: SettingsPlatform.ALL }, false, false)).toBe(true);
	});

	it('leaves desktop settings off a phone', () => {
		const onPhone = shownKeys(true);

		for (const key of [SETTINGS_KEYS.SESSION_TABS, SETTINGS_KEYS.SEND_ON_ENTER]) {
			expect(onPhone).not.toContain(key);
			expect(shownKeys(false)).toContain(key);
		}
	});

	it('leaves agent mode settings out without agent mode', () => {
		expect(shownKeys(false, false)).not.toContain(SETTINGS_KEYS.SESSION_TABS);
		expect(shownKeys(false, true)).toContain(SETTINGS_KEYS.SESSION_TABS);
	});

	it('leaves phone settings off a desktop', () => {
		expect(shownKeys(false)).not.toContain(SETTINGS_KEYS.SHOW_MODEL_ORG_NAME_ON_MOBILE);
		expect(shownKeys(true)).toContain(SETTINGS_KEYS.SHOW_MODEL_ORG_NAME_ON_MOBILE);
	});
});
