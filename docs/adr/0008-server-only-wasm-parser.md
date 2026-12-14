# The official Cooklang parser, on the server only

Sous parses recipes with `@cooklang/cooklang`, the official Cooklang parser compiled to WASM. Thus, Sous reads each recipe in the same way as CookCLI. Sous does not have its own parser. The browser does not load the parser: the editor preview sends the text to `/api/preview`. When the parser traps on a timer without an amount, `src/lib/server/cooklang/parse.ts` parses the recipe again with a fallback.
