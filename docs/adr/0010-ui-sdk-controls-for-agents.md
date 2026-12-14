# Every control is a ui-sdk part, so that agents can use the UI

Each button, input and link that an agent must use is a part from `@ui-sdk/svelte`. ESLint refuses a bare `<button>` or `<input>`. `createAgent` sees only these parts, and each page has an agent test that uses them. `ConfirmDialog` marks the confirm button with `data-agent-confirm`, so a person must approve each destructive action of an agent. The cost is a dependency on ui-sdk, which is a beta version (`0.1.0-beta`).
