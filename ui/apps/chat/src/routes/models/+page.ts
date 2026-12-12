import type { PageLoad } from './$types';
import { ADVANCED_ENABLED } from '@ggml-org/llama-ui/chat/constants/app.constants.ts';
import { ROUTES } from '@ggml-org/llama-ui/chat/constants/routes.constants.ts';
import { loadAppRoute } from '@ggml-org/llama-ui/chat/stores/init.ts';
import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';

// the models manager comes with the advanced build: Llama Chat's link to it lands on a new chat
export const load: PageLoad = ({ fetch }) => {
	if (!ADVANCED_ENABLED) redirect(307, resolve(ROUTES.START));

	return loadAppRoute(fetch);
};
