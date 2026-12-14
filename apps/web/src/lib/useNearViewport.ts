import { useCallback, useEffect, useState } from 'react';

/**
 * Returns a ref callback and whether the element has entered the viewport
 * (within `rootMargin`). Used to defer mounting below-fold cards/panels
 * until the user actually approaches them; reserved placeholders keep
 * layout stable in the meantime.
 */
export function useNearViewport<T extends HTMLElement>(rootMargin = '0px', once = true) {
  const [element, setElement] = useState<T | null>(null);
  const [near, setNear] = useState(false);
  const ref = useCallback((node: T | null) => {
    setElement(node);
  }, []);

  useEffect(() => {
    if (!element || (once && near)) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      entries => {
        const visible = entries.some(entry => entry.isIntersecting);
        setNear(visible);
        if (visible && once) observer.disconnect();
      },
      { rootMargin, threshold: 0.01 }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, once && near, rootMargin, once]);

  return { ref, near } as const;
}
