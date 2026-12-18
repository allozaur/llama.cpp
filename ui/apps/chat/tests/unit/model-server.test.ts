import { MODEL_SERVER_TEXT } from '#lib/constants/index.ts';
import {
	bareModel,
	modelServerId,
	modelUrl,
	qualifyModel,
	serverIdOf,
	setModelServerResolver
} from '#lib/utils/model-server.ts';
import { afterEach, describe, expect, it } from 'vitest';

describe('model names of added servers', () => {
	it('qualifies a model with its server id, and leaves the app own model plain', () => {
		expect(qualifyModel('abc', 'qwen3:8b')).toBe('abc::qwen3:8b');
		expect(qualifyModel('', 'qwen3:8b')).toBe('qwen3:8b');
	});

	it('takes a qualified name apart', () => {
		expect(modelServerId('abc::qwen3:8b')).toBe('abc');
		expect(bareModel('abc::qwen3:8b')).toBe('qwen3:8b');
	});

	it('reads a plain name as a model of the app own server', () => {
		expect(modelServerId('qwen3:8b')).toBe('');
		expect(bareModel('qwen3:8b')).toBe('qwen3:8b');
		expect(modelServerId(undefined)).toBe('');
		expect(bareModel(null)).toBeNull();
	});

	it('does not read a leading separator as a server id', () => {
		expect(modelServerId('::model')).toBe('');
		expect(bareModel('::model')).toBe('::model');
	});
});

describe('serverIdOf', () => {
	it('gives the same short id for the same address', () => {
		const id = serverIdOf('http://192.168.1.20:8080');

		expect(id).toBe(serverIdOf('http://192.168.1.20:8080'));
		expect(id).toMatch(/^[0-9a-z]+$/);
	});

	it('gives other addresses other ids', () => {
		expect(serverIdOf('http://192.168.1.20:8080')).not.toBe(serverIdOf('http://192.168.1.21:8080'));
	});
});

describe('modelUrl', () => {
	afterEach(() => setModelServerResolver(() => undefined));

	it('sends a model of an added server to that server', () => {
		setModelServerResolver((id) => (id === 'abc' ? 'http://other:8080' : undefined));

		expect(modelUrl('./v1/chat/completions', 'abc::qwen3:8b')).toBe(
			'http://other:8080/v1/chat/completions'
		);
		expect(modelUrl('/props', 'abc::qwen3:8b')).toBe('http://other:8080/props');
	});

	it('throws for a model of a server no longer added, not falling back to the app own', () => {
		expect(() => modelUrl('/props', 'gone::qwen3:8b')).toThrow(MODEL_SERVER_TEXT.UNKNOWN_SERVER);
	});
});
