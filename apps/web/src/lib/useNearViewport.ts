import { useCallback, useEffect, useState } from 'react';

/**
 * Returns a ref callback and whether the element has entered the viewport
 * (within `rootMargin`). Used to defer mounting below-fold cards/panels
 * until the user actually approaches them; reserved placeholders keep
 * layout stable in the meantime.
 */
export function useNearViewport<T extends HTMLElement>(rootMargin = '0px') {
  const [element, setElement] = useState<T | null>(null);
  const [near, setNear] = useState(false);
  const ref = useCallback((node: T | null) => {
    setElement(node);
  }, []);

  useEffect(() => {
    if (!element || near) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin, threshold: 0.01 }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, near, rootMargin]);

  return { ref, near } as const;
}
