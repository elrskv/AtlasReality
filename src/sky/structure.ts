// The sky's code structure (frontend standard, section 2; TD-54): the layers, their feature folders in order,
// and the import rules that keep them apart. eslint.config.js builds its import blocks from here, and
// dev/structure.test.ts checks the folders on disk against the same lists.

import type { Linter } from 'eslint';

/** A `no-restricted-imports` pattern: a glob group or a regular expression, with the reason. */
type ImportPattern = { group: string[]; message: string } | { regex: string; message: string };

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
  '**/*Testing.ts',
  '**/*Fakes.ts',
  '**/unknownService.ts',
] as const;

const HELPER_IMPORT = '(^|/)(testing|[A-Za-z]+Testing|[A-Za-z]+Fakes|unknownService)(\\.ts)?$';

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

const layerPatterns = (layer: Layer): ImportPattern[] => [
  ...LAYER_RULES[layer].groups.map((group) => ({ group, message: LAYER_RULES[layer].message })),
  { regex: '(^|/)main(\\.tsx?)?$', message: ASSEMBLY },
  { regex: '(^|/)wiring/', message: ASSEMBLY },
];

const restrict = (patterns: ImportPattern[]): Linter.RulesRecord => ({
  'no-restricted-imports': ['error', { patterns }],
});

/** One block per feature folder that has later folders: the layer's patterns, the order, no helpers. */
const folderBlocks = (layer: Layer): Linter.Config[] =>
  ORDER[layer].flatMap((folder, index) => {
    const later = ORDER[layer].slice(index + 1);
    if (later.length === 0) return [];
    return [
      {
        files: [`src/${layer}/${folder}/**`],
        ignores: [...HELPERS],
        rules: restrict([
          ...layerPatterns(layer),
          {
            regex: `^(\\.\\./)+(${layer}/)?(${later.join('|')})/`,
            message: `${layer}/${folder} sits below ${later.join(', ')}: it may not import them (frontend standard, section 2).`,
          },
          {
            regex: HELPER_IMPORT,
            message: 'Production code does not import a test helper (frontend standard, section 2).',
          },
        ]),
      },
    ];
  });

/**
 * The import blocks of the sky, in the order they go into the config: each layer's block, then its folders'
 * blocks. A later `no-restricted-imports` replaces an earlier one, so every folder block restates its layer.
 */
export const importBlocks = (): Linter.Config[] =>
  LAYERS.flatMap((layer) => [
    { files: [`src/${layer}/**`], rules: restrict(layerPatterns(layer)) },
    ...folderBlocks(layer),
  ]);
