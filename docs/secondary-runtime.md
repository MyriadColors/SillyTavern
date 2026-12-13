# Secondary runtime application copy

Create the generated application copy with:

```sh
npm run build:secondary-runtime
```

The output is written to `build/secondary-runtime/`. It preserves the application module and asset layout, emits the checked TypeScript modules as unbundled ESM, and includes the root `package.json` and `bun.lock`. The directory is generated, ignored by Git, and is not the source of truth; do not edit or commit it.

The copy intentionally excludes configuration and user state, including user data, credentials, backups, installed plugins, and third-party extensions. Supply absolute paths to an external config and data root when launching:

```sh
cd /path/to/build/secondary-runtime
bun install --frozen-lockfile --ignore-scripts
node server.js --configPath /absolute/path/to/config.yaml --dataRoot /absolute/path/to/data
```

The emitted server targets Node.js 20 or later. Bun is used to install dependencies from the copied lockfile; Node runs the application. Bun remains the primary source runtime. Deno and Electron compatibility are evaluated separately in the scheduled runtime checks.

Each build stages a fresh copy and replaces the prior generated output only after the build and local-import checks succeed. If a build fails, the last successful output remains in place. The builder refuses to replace an output directory it did not create. Rebuilding replaces the generated tree, including its installed dependencies, so run `bun install --frozen-lockfile --ignore-scripts` again afterward.