import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

// The cloud container has Chromium in this place. Its build can be another one than the pinned Playwright expects.
const CONTAINER_CHROMIUM = '/opt/pw-browsers/chromium';

export function launchBrowser() {
	const isContainerBuild = !existsSync(chromium.executablePath()) && existsSync(CONTAINER_CHROMIUM);
	return chromium.launch(isContainerBuild ? { executablePath: CONTAINER_CHROMIUM } : {});
}
