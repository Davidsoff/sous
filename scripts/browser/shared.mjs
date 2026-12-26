// What seed.mjs, review.mjs and shots.mjs share: the recipes and the week of the seed, the browser context and the errors.
export const recipes = {
	pomodoro: 'Mains/Spaghetti al Pomodoro',
	longTitle: 'Mains/Lemon Roast Chicken with a Very Long Title for Wrapping Checks', // 62 characters
	withErrors: 'Mains/Chilli with Errors',
	sauce: 'Basics/Tomato Sauce',
	bare: 'Toast' // no title, folder, servings or time
};

// The seed always has this week, also when it is not the current week or the next one.
export const reviewWeek = '2026-W49';

export const viewports = [
	{ name: 'phone', size: { width: 390, height: 844 }, mobile: true },
	{ name: 'desktop', size: { width: 1280, height: 800 }, mobile: false }
];
export const schemes = ['light', 'dark'];

/**
@param {{ size: { width: number, height: number }, mobile: boolean }} viewport
@param {string} colorScheme
*/
export function contextOptions({ size, mobile }, colorScheme) {
	return { viewport: size, colorScheme, hasTouch: mobile, isMobile: mobile, reducedMotion: 'reduce', timezoneId: 'UTC' };
}

// The message of a Playwright error has a call log after its first line.
/**
@param {unknown} error
*/
export function firstLine(error) {
	const [line = ''] = String(error).split('\n', 1);
	return line;
}
