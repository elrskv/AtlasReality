// A layer of the overlay that can be switched off for touches, keys and screen readers while a window
// above it holds them (the card). `inert` is set on the element: Preact's types do not know the attribute.

import { createContext, type ComponentChildren, type JSX } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

/** Whether the layer a window stands in is switched off at the moment: a window under the card is. */
export const InertContext = createContext(false);

export function Layer({
  inert,
  children,
}: {
  readonly inert: boolean;
  readonly children: ComponentChildren;
}): JSX.Element {
  const root = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (root.current !== null) root.current.inert = inert;
  }, [inert]);
  return (
    <div ref={root}>
      <InertContext.Provider value={inert}>{children}</InertContext.Provider>
    </div>
  );
}
