// biome-ignore-all lint/suspicious/noTemplateCurlyInString: The fixtures are source code to lint.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const repository = fileURLToPath(new URL("../", import.meta.url));
const temporary = mkdtempSync(join(tmpdir(), "devkit-eslint-"));
after(() => rmSync(temporary, { force: true, recursive: true }));

function run(command, args, cwd, expectedStatus = 0) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 2 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 120_000,
  });
  assert.ifError(result.error);
  assert.equal(
    result.status,
    expectedStatus,
    `${command} ${args.join(" ")}\n${result.stdout}\n${result.stderr}`,
  );
  return result.stdout;
}

// npm 12 prints an object keyed by package name. Earlier versions print an array.
const [packed] = Object.values(
  JSON.parse(
    run("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", temporary], repository),
  ),
);
const consumer = join(temporary, "consumer");
mkdirSync(consumer);
writeFileSync(
  join(consumer, "package.json"),
  JSON.stringify({
    private: true,
    type: "module",
    dependencies: {
      "@prb/devkit": `file:${join(temporary, packed.filename)}`,
      "@typescript-eslint/parser": "8.70.1",
      eslint: "10.11.0",
      jiti: "2.6.1",
      typescript: "5.9.3",
    },
  }),
);
run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], consumer);

const resolve = createRequire(join(consumer, "package.json")).resolve;
const load = async (specifier) => (await import(pathToFileURL(resolve(specifier)).href)).default;
const plugin = await load("@prb/devkit/eslint");
const parser = await load("@typescript-eslint/parser");
const { Linter } = await load("eslint");

function violations(code) {
  const messages = new Linter().verify(
    code,
    {
      files: ["**/*.tsx"],
      plugins: { devkit: plugin },
      rules: { "devkit/no-classname-concatenation": "error" },
      languageOptions: {
        ecmaVersion: "latest",
        parser,
        parserOptions: { ecmaFeatures: { jsx: true } },
        sourceType: "module",
      },
    },
    { filename: "fixture.tsx" },
  );
  return messages.map(({ message, messageId }) => messageId ?? message);
}

const concatenation = "noConcatenation";
const interpolation = "noInterpolation";

/** Expected violations are in source order. */
const cases = {
  "arrays and joined class lists": [
    ['const classes = ["text-" + color]; <div className={classes} />;', [concatenation]],
    [
      'const classes = ["flex", `text-${color}`].join(" "); <div className={classes} />;',
      [interpolation],
    ],
    [
      `const extra = { active: "text-" + color };
       const map = { ...extra, get unused() { return "label-" + color; } };
       <div className={map.join(" ")} />;
       <div className={[, \`bg-\${tone}\`].join(" ")} />;
       <div className={("border-" + width).join(" ")} />;
       <div className={null.join(" ")} />;
       <div className={external.join(" ")} />;`,
      [concatenation, interpolation, concatenation],
    ],
  ],
  "branches of a class expression, but not their conditions": [
    [
      'const nested = active ? "text-red-500" : "text-" + color; <div className={nested} />;',
      [concatenation],
    ],
    ['<div className={"bg-" + color || "bg-red-500"} />;', [concatenation]],
    ['<div className={styles ?? "bg-" + color} />;', [concatenation]],
    ['<div className={label === `Account ${state}` ? "flex" : "block"} />;', []],
    ['<div className={`Account ${state}` && "flex"} />;', []],
    ['<div className={(styles = "text-" + color)} />;', [concatenation]],
    ['<div className={(sideEffect(), "text-" + color)} />;', [concatenation]],
    ['<div className={(`side-effect-${tone}`, "flex")} />;', []],
    [
      'async function View() { return <div className={await ("text-" + color)} />; }',
      [concatenation],
    ],
    ['function* View() { return <div className={yield ("text-" + color)} />; }', [concatenation]],
    ["function* View() { return <div className={yield} />; }", []],
  ],
  "class helper inputs, where object keys are classes and values are conditions": [
    ['cn("flex", "items-" + "center");', [concatenation]],
    ['twJoin(["grid", `grid-${tone}`]);', [interpolation]],
    ['twMerge("p-2", `p-${tone}`);', [interpolation]],
    ["clsx({ [`text-${tone}`]: true, hidden: `label-${tone}` });", [interpolation]],
    ['cx((`condition-${tone}` && "flex") || (fallback ?? "text-" + color));', [concatenation]],
    ["cn(active && { [`bg-${color}`]: true });", [interpolation]],
    ['const map = { ["text-" + size]: true } as const; cn(map);', [concatenation]],
    [
      `const list = [, "text-" + color];
       const keys = { [\`bg-\${tone}\`]: true };
       cn(...list, active ? keys : { static: \`condition-\${tone}\` });
       clsx({ ...keys });`,
      [concatenation, interpolation],
    ],
    [
      `const classes = { ["text-" + size]: \`enabled-\${size}\` };
       const props = { className: cn(clsx(classes), twJoin("grid", \`grid-\${size}\`)) };
       <div className={props.className} />;`,
      [concatenation, interpolation],
    ],
    [
      'cn("flex", on && "block", { hidden: label }, external, undefined); cx(); clsx(["p-2", { invisible: url }]);',
      [],
    ],
  ],
  "class properties of objects and class components": [
    [
      `const props = { "class": \`bg-\${tone}\`, [null]: "unrelated-" + tone,
         get className() { return "ignored-" + tone; }, 1: "also-" + tone };`,
      [interpolation],
    ],
    [
      'class View { className = "text-" + color; cellClassName; title = `label-${color}`; }',
      [concatenation],
    ],
  ],
  "functions that produce classes": [
    [
      '<NavLink className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} />;',
      [interpolation],
    ],
    [
      `function classes(active) {
         function unrelated() { return "label-" + active; }
         if (active) { return "text-" + active; }
         try { return; } finally { unrelated(); }
       }
       const expression = function () { for (;;) { return \`bg-\${tone}\`; } };
       <><div className={classes} /><div className={expression} /></>;`,
      [concatenation, interpolation],
    ],
    [
      `function classes() { function label() { return \`Hello \${name}\`; } return \`text-\${color}\`; }
       const alias = classes;
       const otherClasses = () => "bg-" + color;
       <div className={alias() || otherClasses()} />;`,
      [interpolation, concatenation],
    ],
    [
      `function classes() { function label() { return \`Hello \${name}\`; } return active ? "flex" : "block"; }
       <div className={classes()} />;`,
      [],
    ],
    ["<div className={service.generate(`label-${tone}`)} />;", []],
  ],
  "interpolated and concatenated class attributes": [
    [
      "function Example({ className }: { className: string }) { return <div className={`flex ${className}`} />; }",
      [interpolation],
    ],
    ['<div class={"text-" + color} />;', [concatenation]],
    ['<Table cellClassName={"tabular-" + "nums"} />;', [concatenation]],
    [
      '<><div className="flex" /><div className /><div className={/* empty */} /><div className={`flex`} /></>;',
      [],
    ],
    ["<div ns:className={`metadata-${tone}`} data-url={`/accounts/${id}`} />;", []],
    ["<div className={1 - 2} />;", []],
  ],
  "local variables": [
    ["const a = `flex ${extra}`; const b = a; <div className={b} />;", [interpolation]],
    ["let styles; styles = `flex ${extra}`; <div className={styles} />;", [interpolation]],
    ['let late; <div className={late} />; late = "bg-" + color;', []],
    [
      'const styles = "text-" + color; function View() { const styles = "flex"; return <div className={styles} />; }',
      [],
    ],
    [
      "const first = second; const second = first; <div className={first} />; cn(first.active); tv(first);",
      [],
    ],
    [
      'const styles = "text-" + color; cn(styles, styles); <><div className={styles} /><div cellClassName={styles} /></>;',
      [concatenation],
    ],
  ],
  "only the selected members of class maps": [
    [
      "const props = { className: 'flex', title: `Hello ${name}` }; <div className={props.className} />;",
      [],
    ],
    [
      "const map = { on: `text-${color}`, off: 'flex' }; <div className={map[state]} />;",
      [interpolation],
    ],
    [
      "const map = { on: `text-${color}`, off: 'flex' } as const; <div className={map.on} />;",
      [interpolation],
    ],
    ["const map = { on: `text-${color}`, off: 'flex' }; <div className={map.off} />;", []],
    [
      'const map = ({ on: "text-" + color } satisfies Classes); <div className={map?.on} />;',
      [concatenation],
    ],
    [
      'const base = { on: "text-" + color }; const map = { ...base }; <div className={map["on"]} />;',
      [concatenation],
    ],
    ['const list = [, "text-" + color]; <div className={list[1]} />;', [concatenation]],
    ['const list = [, "text-" + color]; <div className={list[index]} />;', [concatenation]],
    ['const list = [, "text-" + color]; <div className={list[0]} />;', []],
    ['const list = ["text-" + color]; <div className={list["length"]} />;', []],
    ["const map = {}; <><div className={map[null]} /><div className={external.active} /></>;", []],
    [
      'const palette = { ok: "flex", bad: "bg-" + tone } as const; cn(palette.ok, palette.bad, palette.bad);',
      [concatenation],
    ],
    [
      'const palette = { ok: "flex", bad: "bg-" + tone } as const; <div className={active ? palette.ok : palette.bad} />;',
      [concatenation],
    ],
  ],
  "tailwind-variants options": [
    [
      `tv({
         base: \`base \${size}\`,
         slots: { icon: "size-" + size },
         variants: { tone: { red: \`text-\${size}\`, blue: { base: "text-" + size, icon: "fill-blue-500" } } },
         compoundVariants: [{ tone: \`condition-\${size}\`, class: "gap-" + size }],
         compoundSlots: [{ slots: [\`metadata-\${size}\`], tone: \`condition-\${size}\`, className: "p-" + size }],
         defaultVariants: { tone: \`default-\${size}\` },
       });`,
      [interpolation, concatenation, interpolation, concatenation, concatenation, concatenation],
    ],
    ['const slots = { label: "text-" + size } as const; tv({ slots });', [concatenation]],
    ['const variants = { tone: { base: "text-" + size } }; tv({ variants });', [concatenation]],
    ['const options = { base: "text-" + size } as const; tv({ ...options });', [concatenation]],
    [
      'const group = { tone: { on: "text-" + size } } as const; tv({ variants: { ...group } });',
      [concatenation],
    ],
    [
      `const options = {
         slots: { base: \`text-\${color}\` } as const,
         variants: { tone: { red: { base: "text-" + color, icon: "fill-red-500" } } } as const,
         defaultVariants: { tone: "default-" + color },
       } as const satisfies Options;
       tv(options);`,
      [interpolation, concatenation],
    ],
    ["tv({ variants: { size: [, `p-${size}`] } });", [interpolation]],
    ['tv({ slots: "m-" + size });', [concatenation]],
    ["tv({ base: `text-${color}` } as const);", [interpolation]],
    ["tv({ base: `text-${color}` } satisfies Options);", [interpolation]],
    ['tv({ base: "text-red-500" } as const satisfies Options);', []],
    [
      `tv(); tv(external); tv("metadata");
       tv({ ...other, variants: external, compoundSlots: [, external], compoundVariants: [null],
         get slots() { return "meta-" + size; }, [null]: "meta-" + size });`,
      [],
    ],
  ],
  "type wrappers": [
    ['<div className={("text-" + color) as string} />;', [concatenation]],
    ['<div className={("text-" + color) satisfies string} />;', [concatenation]],
    ['<div className={("text-" + color)!} />;', [concatenation]],
    ["<div className={factory<string>} />;", []],
  ],
};

for (const [name, fixtures] of Object.entries(cases)) {
  test(`no-classname-concatenation checks ${name}`, () => {
    for (const [code, expected] of fixtures) {
      assert.deepEqual(violations(code), expected, code);
    }
  });
}

test("a TypeScript ESLint config type-checks and lints with the packed plugin", () => {
  const { version } = JSON.parse(readFileSync(join(repository, "package.json"), "utf8"));
  assert.deepEqual(plugin.meta, { name: "@prb/devkit", version });

  writeFileSync(
    join(consumer, "eslint.config.ts"),
    `import devkit from "@prb/devkit/eslint";
import tsParser from "@typescript-eslint/parser";
import type { Linter } from "eslint";

const config: Linter.Config[] = [
  {
    files: ["**/*.tsx"],
    languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { devkit },
    rules: { "devkit/no-classname-concatenation": "error" },
  },
];

export default config;
`,
  );
  const tsc = ["node_modules/typescript/bin/tsc", "--noEmit", "--strict", "--skipLibCheck"];
  const modules = ["--module", "nodenext", "--target", "es2022"];
  run(process.execPath, [...tsc, ...modules, "eslint.config.ts"], consumer);

  const lint = ["node_modules/eslint/bin/eslint.js", "fixture.tsx"];
  writeFileSync(join(consumer, "fixture.tsx"), "<div className={`text-${color}`} />;\n");
  assert.match(run(process.execPath, lint, consumer, 1), /devkit\/no-classname-concatenation/);
  writeFileSync(join(consumer, "fixture.tsx"), '<div className="text-red-500" />;\n');
  run(process.execPath, lint, consumer);
});
