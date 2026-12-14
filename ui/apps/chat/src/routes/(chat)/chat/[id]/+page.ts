import type { PageLoad } from './$types';
import { loadAppRoute } from '@ggml-org/llama-ui/chat/stores/init.ts';

export const load: PageLoad = ({ fetch }) => loadAppRoute(fetch);
