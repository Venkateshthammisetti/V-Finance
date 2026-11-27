import { useEffect, useState } from 'react';

/**
 * Resolves CSS custom properties to concrete colours for SVG chart libraries,
 * which write colours as attributes where var() is not reliable.
 * Re-reads when the theme attribute or the OS colour scheme changes.
 */
export function useCssVars<const K extends readonly string[]>(names: K): Record<K[number], string> {
  const read = () => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(names.map((name) => [name, style.getPropertyValue(`--${name}`).trim()])) as Record<
      K[number],
      string
    >;
  };
  const [values, setValues] = useState(read);

  useEffect(() => {
    const update = () => setValues(read());
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    media?.addEventListener('change', update);
    return () => {
      observer.disconnect();
      media?.removeEventListener('change', update);
    };
    // names is a const tuple from the call site; reading it once is intended.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return values;
}
