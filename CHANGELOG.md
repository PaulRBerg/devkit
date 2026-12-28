# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Common Changelog](https://common-changelog.org/).

This package does not follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Versions are bumped
pragmatically: any release may include breaking changes regardless of the version number, and the major version is not
reserved for breaking changes. Review the changelog before upgrading.

## [1.3.0] - 2026-12-28

### Added

- Add the `@prb/devkit/eslint` plugin with the `no-classname-concatenation` rule

## [1.2.1] - 2026-12-07

### Fixed

- Stop the dependency cache of the `setup` action from growing with every lockfile change

## [1.2.0] - 2026-10-28

### Changed

- Require Biome 2.6.2 or later and support composition with Ultracite 8.1.0
- Rename the disabled Tailwind sorting rule for Biome 2.6, preserving ESLint's class-ordering policy
- Allow React Compiler to memoize JSX callbacks without requiring manual `useCallback`
- Preserve Prettier ownership of Markdown and YAML formatting after Biome adds support

### Added

- Test packed Biome presets against Biome 2.6.2 and Ultracite 8.1.0
- Run shared quality checks and helper tests in CI

### Fixed

- Count CSV/TSV validation errors with the report's TSV delimiter
- Make shell formatting portable in CI

[1.3.0]: https://github.com/PaulRBerg/devkit/releases/tag/v1.3.0
[1.2.1]: https://github.com/PaulRBerg/devkit/releases/tag/v1.2.1
[1.2.0]: https://github.com/PaulRBerg/devkit/releases/tag/v1.2.0

## [1.1.1] - 2026-10-07

### Changed

- Declare `@biomejs/biome` `>=2.5.0` as an optional peer dependency, since the Biome configs require it

[1.1.1]: https://github.com/PaulRBerg/devkit/releases/tag/v1.1.1

## [1.1.0] - 2026-10-07

### Added

- Add the `evm.just` module with Foundry and Solidity recipes ported from `@sablier/devkit`

[1.1.0]: https://github.com/PaulRBerg/devkit/releases/tag/v1.1.0

## [1.0.4] - 2026-10-02

### Fixed

- Parse structured Vercel deployment output and validate the deployment URL
  ([`515a319`](https://github.com/PaulRBerg/devkit/commit/515a319))
- Close subprocess output after capturing the deployment URL
  ([`515a319`](https://github.com/PaulRBerg/devkit/commit/515a319))

[1.0.4]: https://github.com/PaulRBerg/devkit/releases/tag/v1.0.4

## [1.0.3] - 2026-09-19

### Fixed

- Fix Vitest 4/5 startup with omitted options ([`567ace6`](https://github.com/PaulRBerg/devkit/commit/567ace6))
- Replace the removed Vitest CI reporter ([`567ace6`](https://github.com/PaulRBerg/devkit/commit/567ace6))

[1.0.3]: https://github.com/PaulRBerg/devkit/releases/tag/v1.0.3

## [1.0.2] - 2026-07-08

### Changed

- Simplify `type-check` to use `tsc` directly ([`b0df560`](https://github.com/PaulRBerg/devkit/commit/b0df560))

[1.0.2]: https://github.com/PaulRBerg/devkit/releases/tag/v1.0.2

## [1.0.1] - 2026-06-30

### Changed

- Simplify `short` flag attributes in `just` recipes ([`9e5a350`](https://github.com/PaulRBerg/devkit/commit/9e5a350))

[1.0.1]: https://github.com/PaulRBerg/devkit/releases/tag/v1.0.1

## [1.0.0] - 2026-06-29

_First release._

[1.0.0]: https://github.com/PaulRBerg/devkit/releases/tag/v1.0.0
