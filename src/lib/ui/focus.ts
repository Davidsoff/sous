// An attachment. The element takes the focus when it shows, because the control that opened it can be gone or far away.
export function takeFocus(element: Pick<HTMLElement, 'focus'>): void {
	element.focus();
}
