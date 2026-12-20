// The sky's code structure (frontend standard, section 2; TD-54): the layers, their feature folders in order,
// and the import rules that keep them apart. eslint.config.js builds its import blocks from here, and
// dev/structure.test.ts checks the folders on disk against the same lists.

import type { Linter } from 'eslint';

/** A `no-restricted-imports` pattern: a glob group or a regular expression, with the reason. */
type ImportPattern =
  { group: string[]; message: string } | { regex: string; message: string; caseSensitive: boolean };

export const LAYERS = ['game', 'engine', 'ui', 'api'] as const;
export type Layer = (typeof LAYERS)[number];

/** Feature folders of each layer, lowest first: a file imports from its own folder and earlier ones only. */
export const ORDER: Readonly<Record<Layer, readonly string[]>> = {
  game: ['core', 'sky', 'camera', 'labels', 'reveal', 'input', 'journey', 'answer', 'card', 'meter'],
  engine: ['core', 'platform', 'stars', 'links', 'reveal', 'nebula', 'card', 'meter', 'scene'],
  ui: ['locales', 'core', 'card', 'sky', 'answer', 'meter', 'shell'],
  api: [],
};

/** A layer with more code files than this is split into folders. */
export const FLAT_LIMIT = 25;

/** Test files and test helpers: they may import any folder of their layer; production never imports a helper. */
export const HELPERS = [
  '**/*.test.ts',
  '**/*.test.tsx',
  '**/testing.ts',
  '**/testing.tsx',
  '**/*Testing.ts',
  '**/*Testing.tsx',
  '**/*Fakes.ts',
  '**/*Fakes.tsx',
  '**/unknownService.ts',
] as const;

// The same files as HELPERS, as an import path: a test is not imported by production code either.
const HELPER_IMPORT = '(^|/)(testing|[^/]+Testing|[^/]+Fakes|unknownService|[^/]+\\.test)(\\.[jt]sx?)?$';
const HELPER_MESSAGE =
  'Production code does not import a test or a test helper (frontend standard, section 2).';

// A relative path in its one canonical form (`./x`, `../../a/b`): no `.` or `..` segment after the leading run
// and no empty segment, so `.././sky/x` cannot slip past the folder order written for `../sky/x`.
const CANONICAL = '^(?=\\.)(?!(\\./|(\\.\\./)+)([\\w@-][\\w.@-]*/)*[\\w@-][\\w.@-]*$)';
const CANONICAL_MESSAGE =
  'Write a relative import in its shortest form: ./x or ../x, no ./ or ../ inside the path.';

const RENDERING = ['three', 'three/*'];
// `@preact/signals-core` is not markup: game state is built on it, the windows read it through `@preact/signals`.
const MARKUP = ['preact', 'preact/*', '@preact/signals', '@preact/preset-vite'];

const ASSEMBLY = 'the assembly (main.ts, wiring/) imports the layers; no layer imports it (TD-25).';

/** What each layer may not import, as in the frontend standard, section 4. */
const LAYER_RULES: Readonly<Record<Layer, { readonly message: string; readonly groups: string[][] }>> = {
  game: {
    message: 'game is pure: no rendering, markup or service code (frontend standard, section 4).',
    groups: [RENDERING, MARKUP, ['**/engine/**', '**/ui/**', '**/api/**', '**/dev/**']],
  },
  engine: {
    message: 'engine draws the game state; it does not know windows or the service.',
    groups: [MARKUP, ['**/ui/**', '**/api/**']],
  },
  ui: {
    message: 'ui reads the game state; it does not draw the scene or call the service.',
    groups: [RENDERING, ['**/engine/**', '**/api/**']],
  },
  api: {
    message: 'api implements the game port; nothing else.',
    groups: [RENDERING, MARKUP, ['**/engine/**', '**/ui/**']],
  },
};

// ESLint compiles `regex` case-insensitively unless told otherwise; paths here are exact.
const exact = (regex: string, message: string): ImportPattern => ({ regex, message, caseSensitive: true });
const helper = exact(HELPER_IMPORT, HELPER_MESSAGE);
const canonical = exact(CANONICAL, CANONICAL_MESSAGE);
const noMain = exact('^(\\.\\./)+main(\\.[jt]sx?)?$', ASSEMBLY);

const layerPatterns = (layer: Layer): ImportPattern[] => [
  ...LAYER_RULES[layer].groups.map((group) => ({ group, message: LAYER_RULES[layer].message })),
  noMain,
  exact('(^|/)wiring/', ASSEMBLY),
  canonical,
];

const restrict = (patterns: ImportPattern[]): Linter.RulesRecord => ({
  'no-restricted-imports': ['error', { patterns }],
});

/** The production code of a layer: per feature folder, the layer's patterns, the order and no helpers. */
const productionBlocks = (layer: Layer): Linter.Config[] => {
  if (ORDER[layer].length === 0) {
    return [
      {
        files: [`src/${layer}/**`],
        ignores: [...HELPERS],
        rules: restrict([...layerPatterns(layer), helper]),
      },
    ];
  }
  return ORDER[layer].map((folder, index) => {
    const later = ORDER[layer].slice(index + 1);
    const order =
      later.length === 0
        ? []
        : [
            exact(
              `^(\\./)?(\\.\\./)+(${layer}/)?(${later.join('|')})(/|$)`,
              `${layer}/${folder} sits below ${later.join(', ')}: it may not import them (frontend standard, section 2).`,
            ),
          ];
    return {
      files: [`src/${layer}/${folder}/**`],
      ignores: [...HELPERS],
      rules: restrict([...layerPatterns(layer), ...order, helper]),
    };
  });
};

/**
 * The import blocks of the sky, in the order they go into the config: each layer's block (tests and helpers
 * included), then the blocks of its production code, then the assembly's. A later `no-restricted-imports`
 * replaces an earlier one, so every production block restates its layer.
 */
export const importBlocks = (): Linter.Config[] => [
  ...LAYERS.flatMap((layer) => [
    { files: [`src/${layer}/**`], rules: restrict(layerPatterns(layer)) },
    ...productionBlocks(layer),
  ]),
  { files: ['src/main.ts', 'src/main.tsx', 'src/wiring/**'], rules: restrict([canonical]) },
  { files: ['src/main.ts', 'src/main.tsx'], rules: restrict([canonical, helper]) },
  {
    // Each assembly file builds one piece for main.ts: it imports neither main.ts nor another assembly file.
    // Its test imports it, and is left to the block above.
    files: ['src/wiring/**'],
    ignores: [...HELPERS],
    rules: restrict([
      canonical,
      helper,
      noMain,
      exact('^\\./', 'Only main.ts imports an assembly file (frontend standard, section 4).'),
    ]),
  },
];
