import { appRootPath, isAgentPath } from '#lib/utils/app-path.ts';
import { describe, expect, it } from 'vitest';

describe('isAgentPath', () => {
	it('is true for a path that ends in /agent', () => {
		expect(isAgentPath('/agent')).toBe(true);
		expect(isAgentPath('/prefix/agent')).toBe(true);
	});

	it('is false for the chat UI and for other paths', () => {
		expect(isAgentPath('/')).toBe(false);
		expect(isAgentPath('/agent/')).toBe(false);
		expect(isAgentPath('/agents')).toBe(false);
		expect(isAgentPath('/my-agent')).toBe(false);
	});
});

describe('appRootPath', () => {
	it('drops the agent part', () => {
		expect(appRootPath('/agent')).toBe('/');
		expect(appRootPath('/prefix/agent')).toBe('/prefix/');
	});

	it('leaves the chat UI root as it is', () => {
		expect(appRootPath('/')).toBe('/');
		expect(appRootPath('/prefix/')).toBe('/prefix/');
	});
});
