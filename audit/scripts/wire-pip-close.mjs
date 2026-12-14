import { readFileSync, writeFileSync } from 'node:fs';

const path = 'apps/web/src/components/PipProvider.tsx';
let t = readFileSync(path, 'utf8');
const swaps = [
  ["{ label: \"I'll explore\", onClick: () => setMessage(null) }", "{ label: \"I'll explore\", onClick: () => closeMessage() }"],
  ["const timer = window.setTimeout(() => setMessage(null), 12000);", "const timer = window.setTimeout(() => closeMessage(), 12000);"],
  ["if (next.muted) setMessage(null);", "if (next.muted) closeMessage();"],
  ["if (!tour) setMessage(null);", "if (!tour) closeMessage();"]
];
for (const [a, b] of swaps) {
  if (!t.includes(a)) console.log('MISS:', a.slice(0, 60));
  t = t.split(a).join(b);
}
// Insert closeMessage after returnToDock definition.
const anchor = `  const returnToDock = useCallback(() => {
    flyTargetRef.current = null;
    setFly(null);
  }, []);`;
if (!t.includes(anchor)) console.log('MISS anchor returnToDock');
t = t.replace(anchor, `${anchor}

  const closeMessage = useCallback(() => {
    setMessage(null);
    returnToDock();
  }, [returnToDock]);`);
writeFileSync(path, t);
console.log('done');
