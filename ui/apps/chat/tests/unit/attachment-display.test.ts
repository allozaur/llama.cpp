// The order getAttachmentDisplayItems returns: the order the attachments were added in, as the
// attachment lists show them.

import { AttachmentType } from '@ggml-org/llama-ui/chat/enums/index.ts';
import type { DatabaseMessageExtra } from '@ggml-org/llama-ui/chat/types/database.js';
import { getAttachmentDisplayItems } from '@ggml-org/llama-ui/chat/utils/attachment-display.ts';
import { describe, expect, it } from 'vitest';

const attachments = ['first.png', 'second.png'].map(
	(name): DatabaseMessageExtra => ({
		base64Url: `data:image/png;base64,${name}`,
		name,
		type: AttachmentType.IMAGE
	})
);

describe('getAttachmentDisplayItems', () => {
	it('keeps the order they were added in', () => {
		const names = getAttachmentDisplayItems({ attachments }).map((item) => item.name);

		expect(names).toEqual(['first.png', 'second.png']);
	});
});
