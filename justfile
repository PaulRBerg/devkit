import "./just/base.just"
import "./just/csv.just"

# ---------------------------------------------------------------------------- #
#                                 DEPENDENCIES                                 #
# ---------------------------------------------------------------------------- #

# BATS: https://github.com/bats-core/bats-core
bats := require("bats")

# ShellCheck: https://github.com/koalaman/shellcheck
shellcheck := require("shellcheck")

# shfmt: https://github.com/mvdan/shfmt
shfmt := require("shfmt")

# ---------------------------------------------------------------------------- #
#                                   CONSTANTS                                  #
# ---------------------------------------------------------------------------- #

GLOBS_SHELL := ```
    shopt -s globstar nullglob
    arr=(
        **/*.bats
        **/*.bash
        **/*.sh
    )
    echo "${arr[@]}"
```

# ---------------------------------------------------------------------------- #
#                                    SCRIPTS                                   #
# ---------------------------------------------------------------------------- #

[group("checks")]
@full-check:
    just _run-with-status prettier-check
    just _run-with-status biome-check
    just _run-with-status shell-check
    echo ""
    echo '{{ GREEN }}All checks passed!{{ NORMAL }}'

@full-write:
    just _run-with-status prettier-write
    just _run-with-status biome-write
    just _run-with-status shell-write
    echo ""
    echo '{{ GREEN }}All code fixes applied!{{ NORMAL }}'

# Check shell scripts with ShellCheck and shfmt
[group("checks")]
@shell-check:
    shellcheck -x {{ GLOBS_SHELL }}
    shfmt -i 2 -d {{ GLOBS_SHELL }}

# Format shell scripts with shfmt
[group("checks")]
@shell-write:
    shfmt -i 2 -w {{ GLOBS_SHELL }}

# Run CSV validation tests using BATS
[group("tests")]
@test-csv:
    echo "Running CSV validation tests..."
    bats tests/csv.bats

# Run TSV validation tests using BATS
[group("tests")]
@test-tsv:
    echo "Running TSV validation tests..."
    bats tests/tsv.bats

# Test the packed Biome configs with Ultracite in isolated consumers
[group("tests")]
@test-biome:
    node --test tests/biome-compat.test.mjs

# Test the packed ESLint plugin in an isolated consumer
[group("tests")]
@test-eslint:
    node --test tests/eslint-compat.test.mjs

# Test the packed package against Vitest 4 and 5 in isolated consumers
[group("tests")]
@test-vitest:
    node --test tests/vitest-compat.test.mjs

# Test Vercel deployment URL capture
[group("tests")]
@test-vercel:
    PYTHONDONTWRITEBYTECODE=1 python3 -W error::ResourceWarning -m unittest discover -s tests -p 'vercel_helpers_test.py' -v

# Run all tests
[group("tests")]
@test: test-biome test-eslint test-vitest test-vercel
    bats tests/*.bats
alias t := test
