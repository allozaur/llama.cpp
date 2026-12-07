/**
 * Llama Chat's own tools, contributed through the same `tools` point as MCP's: llama-server's,
 * the browser's, and the ones written as JSON schema in Custom JSON. They are activated before
 * any other extension, so a tool name both offer resolves to them.
 */

import type { Extension } from '../types';
import { browserToolProvider } from './browser';
import { customToolProvider } from './custom';
import { llamaServerToolProvider } from './llama-server';

const builtInTools: Extension = {
	activate(ctx) {
		ctx.contribute('tools', llamaServerToolProvider);
		ctx.contribute('tools', browserToolProvider);
		ctx.contribute('tools', customToolProvider);
	}
};

export default builtInTools;
