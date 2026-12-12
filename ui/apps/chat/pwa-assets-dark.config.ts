import { PWA_ASSET_GENERATOR } from '../../lib/ui/src/lib/chat/constants/pwa.constants';
import { writeBrandFavicons } from './scripts/brand-favicons';
import { defineConfig } from '@vite-pwa/assets-generator/config';

writeBrandFavicons();

export default defineConfig({
	headLinkOptions: {
		preset: '2023'
	},
	images: ['static/favicon-dark.svg'],
	preset: {
		apple: {
			sizes: []
		},
		maskable: {
			sizes: []
		},
		transparent: {
			favicons: [[48, 'favicon-dark.ico']],
			padding: PWA_ASSET_GENERATOR.FAVICON_PADDING,
			sizes: []
		}
	}
});
