// Test support for the windows: the sky's tests run without a DOM, so a window is called as a function and the
// tree it returns is walked. A function component inside is called the same way, as a plain function outside
// any render: a component that uses hooks (useRef, useEffect, useModal…) cannot be walked here, and neither
// can what it draws (the open answer, the field). Used by the tests of `ui/` only.

export interface Host {
  readonly tag: string;
  readonly props: Readonly<Record<string, unknown>>;
  /** The text of the element and everything under it. */
  readonly text: string;
}

export interface Drawn {
  /** Every element, the outer before the inner. */
  readonly hosts: readonly Host[];
  readonly text: string;
}

interface Node {
  readonly type: unknown;
  readonly props: unknown;
}

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && 'type' in value && 'props' in value;

const propsOf = (props: unknown): Record<string, unknown> =>
  typeof props === 'object' && props !== null ? Object.fromEntries(Object.entries(props)) : {};

function walk(node: unknown, hosts: Host[]): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map((child: unknown) => walk(child, hosts)).join('');
  if (!isNode(node)) return '';
  const props = propsOf(node.props);
  if (typeof node.type === 'function') {
    // A fragment is a function that returns its children, so it needs no case of its own.
    const result: unknown = Reflect.apply(node.type, undefined, [node.props]);
    return walk(result, hosts);
  }
  if (typeof node.type !== 'string') return '';
  const at = hosts.length;
  hosts.push({ tag: node.type, props, text: '' });
  const text = walk(props['children'], hosts);
  hosts[at] = { tag: node.type, props, text };
  return text;
}

/** Draws what a window returned. */
export function draw(output: unknown): Drawn {
  const hosts: Host[] = [];
  const text = walk(output, hosts);
  return { hosts, text };
}

/** The elements with the class `name`. */
export function withClass(drawn: Drawn, name: string): Host[] {
  return drawn.hosts.filter((host) => {
    const value = host.props['class'];
    return typeof value === 'string' && value.split(' ').includes(name);
  });
}

/** What a click on `host` does. */
export function click(host: Host | undefined): void {
  const handler = host?.props['onClick'];
  if (typeof handler !== 'function') throw new Error('nothing to click');
  Reflect.apply(handler, undefined, []);
}
