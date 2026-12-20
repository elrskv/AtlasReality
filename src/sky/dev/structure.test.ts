// The sky's folders on disk against structure.ts (frontend standard, section 2; TD-54), and the import
// rules built from it, run on made-up paths.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import { FLAT_LIMIT, importBlocks, LAYERS, ORDER, shortestPath } from '../structure';

const SKY = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(SKY, 'src');

// Parts whose files have not been moved into their folders yet; each move takes its part off.
const PENDING = new Set<string>([]);

const entries = (dir: string) => readdirSync(dir, { withFileTypes: true });
const folders = (dir: string) =>
  entries(dir)
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name);
const files = (dir: string) =>
  entries(dir)
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);
const isCode = (name: string) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name);

describe('the folders on disk', () => {
  const split = LAYERS.filter((layer) => ORDER[layer].length > 0);
  const flat = LAYERS.filter((layer) => ORDER[layer].length === 0);

  it.each(split)('%s has only its own feature folders, one level deep, no barrels', (layer) => {
    const dir = join(SRC, layer);
    for (const folder of folders(dir)) {
      expect(ORDER[layer]).toContain(folder);
      expect(folders(join(dir, folder))).toEqual([]);
      expect(files(join(dir, folder))).not.toContain('index.ts');
    }
  });

  // A layer on the pending list must still have files to move, so a finished move has to take it off.
  it.each(split)('%s is either moved whole or still pending', (layer) => {
    const dir = join(SRC, layer);
    if (PENDING.has(layer)) {
      expect(files(dir).filter(isCode).length).toBeGreaterThan(0);
      return;
    }
    expect(files(dir)).toEqual([]);
    expect(folders(dir).sort()).toEqual([...ORDER[layer]].sort());
  });

  it.each(flat)('%s is flat and small enough to stay so', (layer) => {
    const dir = join(SRC, layer);
    expect(folders(dir)).toEqual([]);
    expect(files(dir).filter(isCode).length).toBeLessThanOrEqual(FLAT_LIMIT);
  });

  it.skipIf(PENDING.has('wiring'))('the root holds main.ts, wiring/ and the layers', () => {
    expect(files(SRC).filter((name) => !name.endsWith('.d.ts'))).toEqual(['main.ts']);
    expect(folders(SRC).sort()).toEqual([...LAYERS, 'wiring'].sort());
  });

  // The rule against one assembly file importing another reads `./`: a folder inside wiring/ would walk round it.
  it('wiring/ is flat, hidden folders included', () => {
    const inside = entries(join(SRC, 'wiring')).filter((entry) => entry.isDirectory());
    expect(inside.map((entry) => entry.name)).toEqual([]);
  });
});

describe('the import rules', () => {
  const config: Linter.Config[] = [{ files: ['**/*.ts', '**/*.tsx'] }, ...importBlocks()];
  const linter = new Linter({ cwd: SKY });
  const RULES = ['no-restricted-imports', 'structure/shortest-import', 'structure/static-import'];
  const flagged = (path: string, code: string) =>
    linter
      .verify(code, config, join(SKY, path))
      .filter((message) => message.ruleId !== null && RULES.includes(message.ruleId)).length > 0;
  const reported = (path: string, from: string) =>
    flagged(path, `import { x } from '${from}';\nexport const y = x;\n`);

  it('find the shortest spelling of a relative path', () => {
    expect(shortestPath(join(SKY, 'src/game/core/a.ts'), '../sky/stars')).toBe('../sky/stars');
    expect(shortestPath(join(SKY, 'src/game/core/a.ts'), '../core/model')).toBe('./model');
    expect(shortestPath(join(SKY, 'src/wiring/a.ts'), '../main')).toBe('../main');
  });

  it('take a path that leaves its folder and comes back as a detour', () => {
    expect(reported('src/wiring/makeCard.ts', '../wiring/makeAnswer')).toBe(true);
    expect(reported('src/wiring/makeCard.ts', '../../src/main')).toBe(true);
    expect(reported('src/game/core/model.ts', '../../../src/game/sky/stars')).toBe(true);
    expect(reported('src/game/core/a.ts', '../../../src/game/card/cardText')).toBe(true);
    expect(reported('src/api/a.ts', '../../src/main')).toBe(true);
    expect(reported('src/game/core/a.test.ts', '../core/model')).toBe(true);
    expect(flagged('src/game/core/a.test.ts', "export const m = import('../core/model');")).toBe(true);
    expect(flagged('src/game/core/a.test.ts', 'export const m = import(`../core/model`);')).toBe(true);
    expect(flagged('src/game/core/a.test.ts', "export const m = import('./model');")).toBe(false);
  });

  it('let a test import() only a file of its own folder, written out', () => {
    const dynamic = (from: string) => flagged('src/game/core/a.test.ts', `export const m = import(${from});`);
    expect(dynamic("'../../engine/core/random'")).toBe(true);
    expect(dynamic("'../sky/stars'")).toBe(true);
    expect(dynamic("'./model?copy'")).toBe(true);
    expect(flagged('src/game/core/a.test.ts', "const p = './model';\nexport const m = import(p);")).toBe(
      true,
    );
    expect(dynamic("'./model'")).toBe(false);
  });

  it('take no ?query or #hash on a relative import, which would hide the end of the path', () => {
    expect(reported('src/wiring/makeCard.ts', '../main.ts?copy')).toBe(true);
    expect(reported('src/game/core/a.ts', './testing.ts?copy')).toBe(true);
    expect(reported('src/game/core/a.ts', './model#x')).toBe(true);
    expect(reported('src/game/core/a.ts', './model')).toBe(false);
  });

  it('keep production code away from import.meta.glob, eager or lazy', () => {
    const eager = "export const m = import.meta.glob('../scene/*.ts', { eager: true });";
    expect(flagged('src/engine/core/a.ts', eager)).toBe(true);
    expect(flagged('src/engine/core/a.ts', "export const m = import.meta.glob('../scene/*.ts');")).toBe(true);
    expect(flagged('src/engine/core/a.ts', 'export const m = import.meta.env.DEV;')).toBe(false);
    const worker = "export const w = new Worker(new URL('../journey/journey.ts', import.meta.url));";
    expect(flagged('src/game/core/a.ts', worker)).toBe(true);
    expect(flagged('src/game/core/a.ts', "export const m = import.meta['glob']('../x/*.ts');")).toBe(true);
    expect(flagged('src/game/core/a.test.ts', worker)).toBe(false);
  });

  it('take a helper named only Testing or Fakes as a helper', () => {
    expect(reported('src/game/core/a.ts', './Testing')).toBe(true);
    expect(reported('src/game/core/a.ts', './Fakes')).toBe(true);
  });

  it('keep main.ts out of the assembly tests and helpers too', () => {
    expect(reported('src/wiring/a.test.ts', '../main')).toBe(true);
    expect(reported('src/wiring/wiringTesting.ts', '../main')).toBe(true);
    expect(reported('src/wiring/a.test.ts', './makeCard')).toBe(false);
  });

  it('hold vi.importActual and vi.importMock to a file of their own folder', () => {
    const actual = (from: string) =>
      flagged('src/game/core/a.test.ts', `export const m = vi.importActual(${from});`);
    expect(actual("'../../engine/core/random'")).toBe(true);
    expect(flagged('src/game/core/a.test.ts', "export const m = vi.importMock('../sky/stars');")).toBe(true);
    expect(actual("'./model'")).toBe(false);
  });

  it('keep production code to static imports, however import() is written', () => {
    expect(flagged('src/game/core/a.ts', "export const m = import('../card/cardText');")).toBe(true);
    expect(flagged('src/game/core/a.ts', "export const m = import /* lazy */ ('../card/cardText');")).toBe(
      true,
    );
    expect(flagged('src/game/core/a.ts', "// import('../card/cardText') would\nexport const m = 1;")).toBe(
      false,
    );
    expect(flagged('src/game/core/a.ts', "export const m = 'import(x)';")).toBe(false);
    expect(flagged('src/engine/scene/frame.test.ts', "export const m = import('./frame');")).toBe(false);
  });

  it('report an import of a later folder', () => {
    expect(reported('src/game/core/a.ts', '../sky/stars')).toBe(true);
    expect(reported('src/engine/stars/a.ts', '../../engine/scene/frame')).toBe(true);
    expect(reported('src/game/core/a.ts', '../sky')).toBe(true);
    expect(reported('src/game/core/a.ts', './../sky/stars')).toBe(true);
    expect(reported('src/game/core/a.ts', '../skyLike')).toBe(false);
  });

  it('take a relative path only in its shortest form, so the order cannot be walked around', () => {
    expect(reported('src/game/core/a.ts', '.././sky/stars')).toBe(true);
    expect(reported('src/game/core/a.ts', '../core/../sky/stars')).toBe(true);
    expect(reported('src/game/core/a.ts', '..//sky/stars')).toBe(true);
    expect(reported('src/game/core/a.test.ts', '../core/./model')).toBe(true);
    expect(reported('src/wiring/a.ts', '../game/./core/model')).toBe(true);
    expect(reported('src/ui/core/a.ts', './style.css')).toBe(false);
    expect(reported('src/ui/core/a.ts', '@fontsource/inter/latin-400.css')).toBe(false);
  });

  it('let an earlier folder, the same folder and another layer through', () => {
    expect(reported('src/game/sky/a.ts', '../core/model')).toBe(false);
    expect(reported('src/game/sky/a.ts', './ways')).toBe(false);
    expect(reported('src/engine/card/a.ts', '../../game/card/cardText')).toBe(false);
    expect(reported('src/engine/core/a.ts', '../../game/card/cardText')).toBe(false);
  });

  it('keep the layer boundary inside a folder', () => {
    expect(reported('src/game/card/a.ts', 'three')).toBe(true);
    expect(reported('src/ui/core/a.ts', '../../engine/core/look')).toBe(true);
    expect(reported('src/game/meter/a.ts', 'three')).toBe(true);
  });

  it('keep test helpers out of production and let tests meet any folder', () => {
    expect(reported('src/game/core/a.ts', './testing')).toBe(true);
    expect(reported('src/game/sky/a.ts', '../core/testing')).toBe(true);
    expect(reported('src/game/meter/a.ts', '../core/testing')).toBe(true);
    expect(reported('src/engine/scene/a.ts', '../../game/core/testing')).toBe(true);
    expect(reported('src/ui/shell/a.tsx', '../core/uiTesting')).toBe(true);
    expect(reported('src/api/a.ts', './testing.js')).toBe(true);
    expect(reported('src/wiring/a.ts', '../game/journey/unknownServiceFakes')).toBe(true);
    expect(reported('src/main.ts', './game/core/testing')).toBe(true);
    expect(reported('src/game/sky/a.ts', '../core/windows14Testing')).toBe(true);
    expect(reported('src/game/core/a.ts', './boot.test')).toBe(true);
    expect(reported('src/ui/shell/a.tsx', './windows14.test.tsx')).toBe(true);
    expect(reported('src/wiring/a.ts', '../game/core/boot.test')).toBe(true);
    expect(reported('src/game/core/a.test.ts', '../meter/frameStats')).toBe(false);
    expect(reported('src/game/core/testing.ts', '../journey/journey')).toBe(false);
  });

  it('keep every layer away from the assembly', () => {
    expect(reported('src/ui/shell/a.ts', '../../wiring/makeCard')).toBe(true);
    expect(reported('src/api/a.ts', '../main')).toBe(true);
    expect(reported('src/engine/scene/a.ts', '../../main.ts')).toBe(true);
    expect(reported('src/ui/shell/a.ts', './Main')).toBe(false);
  });

  it('let only main.ts import an assembly file, and no assembly file import main.ts', () => {
    expect(reported('src/wiring/makeCard.ts', '../main')).toBe(true);
    expect(reported('src/wiring/makeCard.ts', './makeAnswer')).toBe(true);
    expect(reported('src/wiring/makeCard.ts', '../game/card/cardWatch')).toBe(false);
    expect(reported('src/wiring/makeMeter.test.ts', './makeMeter')).toBe(false);
    expect(reported('src/main.ts', './wiring/makeCard')).toBe(false);
  });
});
