# People

Centralized, account-wide directory of people. Add a People entry to a project and open it to manage the same shared directory, lists, and source links from any placement.

Applet id: `@rightplace/people`.

This repository holds the Applet's source and its history from the RightPlace Core Applets workspace.

## Building

This folder uses RightPlace's in-app layout (`page/`, `backend/`): add it in the app and develop or build it there.
`pnpm test` and `pnpm typecheck` check it outside the app. Contact avatars come from Core through `ctx.sdk.avatars`
(scope `media:read`).

The backend names the Rust crate `rp-applet-guest`, resolved from a `rightplace-project` checkout beside this
repository's parent folder (`.cargo/config.toml`). It is not published yet.

## License

Apache License 2.0. See [LICENSE](LICENSE).
