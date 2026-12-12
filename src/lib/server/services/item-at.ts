// Unlike `.at()`, a negative index gives no item.
export function itemAt<T>(list: readonly T[], index: number): T | undefined {
	return list[index];
}
