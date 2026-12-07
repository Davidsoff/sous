import { BlockList, isIP } from 'node:net';
import type { AuthConfig } from './config';
import type { Author } from './git';

export interface User {
	id: string;
	name: string;
	email: string;
	groups: string[];
}

export type AuthResult = { ok: true; user: User } | { ok: false; status: 401 | 403; message: string };

export function proxyList(entries: string[]): BlockList {
	const list = new BlockList();
	for (const entry of entries) {
		const parts: (string | undefined)[] = entry.split('/', 2);
		const [address = '', prefix] = parts;
		const type = isIP(address) === 6 ? 'ipv6' : 'ipv4';
		if (isIP(address) === 0) throw new Error(`Not an IP address or range: ${entry}`);
		if (prefix === undefined) list.addAddress(address, type);
		else list.addSubnet(address, Number(prefix), type);
	}
	return list;
}

export function isTrusted(list: BlockList, address: string): boolean {
	// BlockList matches IPv4-mapped IPv6 addresses against IPv4 rules and returns false for non-addresses.
	return list.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
}

export function trustWarning(config: AuthConfig): string | null {
	return config.mode !== 'forward-auth' || config.trustedProxies.length > 0
		? null
		: "AUTH_TRUSTED_PROXIES is not set, so sign-in headers are trusted from any address. Set it to the forward-auth proxy's addresses unless only that proxy can reach the app.";
}

function headerValue(headers: Headers, name: string): string | undefined {
	const value = headers.get(name)?.trim();
	return value === '' ? undefined : value;
}

// Only trust these headers when the app can't be reached except through the forward-auth proxy.
export function authenticate(headers: Headers, clientAddress: string, config: AuthConfig, proxies?: BlockList): AuthResult {
	if (config.mode === 'none') {
		return { ok: true, user: { ...config.devUser, groups: [] } };
	}
	if (config.trustedProxies.length > 0) {
		const list = proxies ?? proxyList(config.trustedProxies);
		if (!isTrusted(list, clientAddress)) {
			return { ok: false, status: 403, message: 'This request did not come through the sign-in proxy.' };
		}
	}
	const id = headerValue(headers, config.userHeader);
	if (!id) {
		return { ok: false, status: 401, message: 'You are not signed in. Open the app through the sign-in proxy (Authelia).' };
	}
	const groups = (headers.get(config.groupsHeader) ?? '')
		.split(',')
		.map((g) => g.trim())
		.filter(Boolean);
	if (config.allowedGroups.length > 0 && groups.every((g) => !config.allowedGroups.includes(g))) {
		return { ok: false, status: 403, message: `Your account is not in a group allowed to use this app.` };
	}
	return {
		ok: true,
		user: {
			id,
			name: headerValue(headers, config.nameHeader) ?? id,
			email: headerValue(headers, config.emailHeader) ?? `${id}@users.noreply`,
			groups
		}
	};
}

export function authorOf(user: User): Author {
	return { name: user.name, email: user.email };
}
