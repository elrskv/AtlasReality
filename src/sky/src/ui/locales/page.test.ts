import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fillPage } from './page';
import { localePage, skyPlugins } from '../../../vite.config';
import { ru as locale } from './ru';

const source = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');

describe('the page title and the canvas label come from the locale at build time (criterion 12)', () => {
  it('index.html holds keys, no Cyrillic', () => {
    expect(source).not.toMatch(/[Ѐ-ӿ]/);
    expect(source).toContain('{{page.title}}');
    expect(source).toContain('{{page.canvasLabel}}');
  });

  it('the built page carries the locale text in place of every key', () => {
    const built = fillPage(source, locale.page);
    expect(built).toContain(`<title>${locale.page.title}</title>`);
    expect(built).toContain(`aria-label="${locale.page.canvasLabel}"`);
    expect(built).not.toContain('{{');
  });

  it('the project config fills the page in the build and in the dev server, its plugin in both lists', () => {
    expect(skyPlugins(false)).toContain(localePage);
    expect(skyPlugins(true)).toContain(localePage);
    // Vite calls the hook in the build and the dev server alike only while nothing limits it (`apply`).
    expect(localePage).not.toHaveProperty('apply');
    expect(Object.keys(localePage).sort()).toEqual(['name', 'transformIndexHtml']);
    const built = localePage.transformIndexHtml(source);
    expect(built).toContain(`<title>${locale.page.title}</title>`);
    expect(built).toContain(`aria-label="${locale.page.canvasLabel}"`);
    expect(built).not.toMatch(/\{\{page\./);
  });

  it('a key the locale does not have stops the build', () => {
    expect(() => fillPage('<title>{{page.missing}}</title>', locale.page)).toThrow(/page\.missing/);
  });

  it('escapes text for HTML', () => {
    expect(fillPage('<p title="{{page.title}}">', { title: 'a "b" & <c>' })).toBe(
      '<p title="a &quot;b&quot; &amp; &lt;c&gt;">',
    );
  });
});
