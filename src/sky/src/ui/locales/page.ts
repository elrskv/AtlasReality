// The page's own text (its title and the canvas's label) comes from the locale when the page is built, as
// all text the author sees does (spec F001, criterion 12; article 15): `index.html` holds keys such as
// `{{page.title}}`, and the build puts the locale's text in their place. Read by `vite.config.ts`.

const KEY = /\{\{page\.(\w+)\}\}/g;

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ESCAPES[c] ?? c);
}

/** `html` with each `{{page.<name>}}` replaced by `page[name]`; a name the locale lacks stops the build. */
export function fillPage(html: string, page: Readonly<Record<string, string>>): string {
  return html.replace(KEY, (_key, name: string) => {
    const text = page[name];
    if (text === undefined)
      throw new Error(`index.html names {{page.${name}}}, which the locale does not have`);
    return escapeHtml(text);
  });
}
