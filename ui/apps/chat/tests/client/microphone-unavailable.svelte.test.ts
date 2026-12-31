import ChatFormActionRecordWrapper from './components/ChatFormActionRecordWrapper.svelte';
import {
	describeMicrophoneError,
	microphoneUnavailableReason,
	VOICE_MICROPHONE_MESSAGE
} from '@ggml-org/llama-voice';
import SettingsChatVoiceTab from '#lib/components/app/settings/SettingsChat/SettingsChatVoiceTab.svelte';
import { VOICE_MODE_MESSAGE } from '#lib/constants/index.ts';
import { settingsStore } from '#lib/stores/index.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('microphoneUnavailableReason', () => {
	it('names HTTPS when the page is not a secure context', () => {
		vi.stubGlobal('isSecureContext', false);

		expect(microphoneUnavailableReason()).toBe(VOICE_MICROPHONE_MESSAGE.insecure);
	});

	it('names the browser when it cannot capture audio', () => {
		vi.stubGlobal('isSecureContext', true);
		vi.stubGlobal('AudioContext', undefined);

		expect(microphoneUnavailableReason()).toBe(VOICE_MICROPHONE_MESSAGE.unsupported);
	});

	it('has nothing to say when the page can record', () => {
		vi.stubGlobal('isSecureContext', true);

		expect(microphoneUnavailableReason()).toBeNull();
	});
});

describe('describeMicrophoneError', () => {
	it.each([
		['NotAllowedError', VOICE_MICROPHONE_MESSAGE.denied],
		['SecurityError', VOICE_MICROPHONE_MESSAGE.denied],
		['NotFoundError', VOICE_MICROPHONE_MESSAGE.notFound],
		['NotReadableError', VOICE_MICROPHONE_MESSAGE.busy]
	])('names a %s', (name, message) => {
		expect(describeMicrophoneError(new DOMException('', name))).toBe(message);
	});

	it("keeps an unknown error's own message", () => {
		expect(describeMicrophoneError(new Error('boom'))).toBe(
			`${VOICE_MICROPHONE_MESSAGE.failed} boom`
		);
	});
});

// the tooltip's trigger wraps the button and takes its name, so the button is the inner one
describe('the record button', () => {
	it('allows retry after a temporary microphone failure', async () => {
		const onMicClick = vi.fn();
		const screen = render(ChatFormActionRecordWrapper, {
			micWarning: VOICE_MICROPHONE_MESSAGE.busy,
			onMicClick
		});
		const button = screen.getByRole('button', { name: /^Recording unavailable: / }).last();

		await expect.element(button).toBeEnabled();
		await button.click();

		expect(onMicClick).toHaveBeenCalledOnce();
	});

	it('starts recording when nothing is wrong', async () => {
		const screen = render(ChatFormActionRecordWrapper, {});

		await expect
			.element(screen.getByRole('button', { name: VOICE_MODE_MESSAGE.voiceMessage }).last())
			.toBeEnabled();
	});

	it('stays disabled when no model can take audio, whatever the microphone', async () => {
		const screen = render(ChatFormActionRecordWrapper, {
			micWarning: VOICE_MICROPHONE_MESSAGE.busy,
			unavailableReason: VOICE_MODE_MESSAGE.unavailable
		});

		await expect
			.element(screen.getByRole('button', { name: VOICE_MODE_MESSAGE.voiceMessage }).last())
			.toBeDisabled();
	});
});

describe('Voice settings', () => {
	it('unblocks the controls after microphone access is restored without starting capture', async () => {
		const status = { onchange: null, state: 'denied' } as PermissionStatus;
		const query = vi.spyOn(navigator.permissions, 'query').mockResolvedValue(status);
		const capture = vi
			.spyOn(navigator.mediaDevices, 'getUserMedia')
			.mockRejectedValue(new Error('unexpected capture'));

		try {
			const screen = render(SettingsChatVoiceTab, {
				fields: [],
				localConfig: settingsStore.config,
				onConfigChange: vi.fn(),
				withPicker: true
			});

			await expect
				.element(screen.getByRole('alert'))
				.toHaveTextContent(VOICE_MICROPHONE_MESSAGE.denied);
			Object.assign(status, { state: 'granted' });
			status.onchange?.(new Event('change'));
			await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();
			expect(screen.container.querySelector('fieldset')?.inert).toBe(false);
			expect(capture).not.toHaveBeenCalled();
		} finally {
			query.mockRestore();
			capture.mockRestore();
		}
	});

	it.each([true, false])(
		'blocks controls and explains HTTP restrictions (inset: %s)',
		async (inset) => {
			vi.stubGlobal('isSecureContext', false);
			const screen = render(SettingsChatVoiceTab, {
				fields: [],
				inset,
				localConfig: settingsStore.config,
				onConfigChange: vi.fn(),
				withPicker: true
			});

			await expect
				.element(screen.getByRole('alert'))
				.toHaveTextContent(VOICE_MICROPHONE_MESSAGE.insecure);
			expect(screen.container.querySelector('fieldset')?.disabled).toBe(true);
			expect(screen.container.querySelector('fieldset')?.inert).toBe(true);
		}
	);
});
