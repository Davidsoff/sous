import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as bindings from '@cooklang/cooklang/pkg/cooklang_wasm_bg.js';

type Bindings = typeof bindings & {
	__wbg_set_wasm(exports: WebAssembly.Exports): void;
};

let parser: InstanceType<typeof bindings.Parser> | null = null;

// The package is built for bundlers (`import * as wasm from "*.wasm"`), which Node can't load,
// so the module is instantiated here against the generated JS glue.
function load(): InstanceType<typeof bindings.Parser> {
	if (parser) return parser;
	const require = createRequire(import.meta.url);
	const module = new WebAssembly.Module(readFileSync(require.resolve('@cooklang/cooklang/pkg/cooklang_wasm_bg.wasm')));
	const glue = bindings as Bindings;
	const imports: WebAssembly.Imports = {};
	for (const entry of WebAssembly.Module.imports(module)) {
		const value = (glue as unknown as Record<string, unknown>)[entry.name];
		(imports[entry.module] ??= {})[entry.name] = value as WebAssembly.ImportValue;
	}
	const instance = new WebAssembly.Instance(module, imports);
	glue.__wbg_set_wasm(instance.exports);
	const start = instance.exports.__wbindgen_start;
	if (typeof start === 'function') start();
	parser = new bindings.Parser();
	return parser;
}

export type RawParseResult = ReturnType<InstanceType<typeof bindings.Parser>['parse']>;

export function parseRaw(text: string): RawParseResult {
	return load().parse(text, null);
}
