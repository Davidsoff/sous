import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as bindings from '@cooklang/cooklang/pkg/cooklang_wasm_bg.js';

type Parser = InstanceType<typeof bindings.Parser>;

const cache: { parser?: Parser } = {};

// The package is built for bundlers (`import * as wasm from "*.wasm"`), which Node can't load,
// so the module is instantiated here against the generated JS glue.
function instantiate(): Parser {
	type Bindings = typeof bindings & {
		__wbg_set_wasm(exports: WebAssembly.Exports): void;
	};
	const require = createRequire(import.meta.url);
	const module = new WebAssembly.Module(readFileSync(require.resolve('@cooklang/cooklang/pkg/cooklang_wasm_bg.wasm')));
	const glue = bindings as Bindings;
	const imports = Object.create(null) as WebAssembly.Imports;
	for (const entry of WebAssembly.Module.imports(module)) {
		// eslint-disable-next-line sous/no-plain-object-lookup -- glue is a module namespace object, which has no prototype.
		const value = (glue as unknown as Record<string, unknown>)[entry.name];
		const moduleImports = imports[entry.module] ?? {};
		moduleImports[entry.name] = value as WebAssembly.ImportValue;
		imports[entry.module] = moduleImports;
	}
	const instance = new WebAssembly.Instance(module, imports);
	glue.__wbg_set_wasm(instance.exports);
	const { __wbindgen_start: start } = instance.exports;
	// Stryker disable next-line all: the Cooklang build has no start function, so no test can run this line
	/* v8 ignore if -- a later Cooklang build can add a start function */ if (typeof start === 'function') (start as () => void)();
	return new bindings.Parser();
}

function load(): Parser {
	cache.parser ??= instantiate();
	return cache.parser;
}

export type RawParseResult = ReturnType<Parser['parse']>;

export function parseRaw(text: string): RawParseResult {
	return load().parse(text, null);
}
