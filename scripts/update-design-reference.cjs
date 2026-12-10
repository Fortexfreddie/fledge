const fs = require('node:fs');
const path = require('node:path');

const workspace = path.resolve(__dirname, '..');
const review = path.join(workspace, '.local', 'web-review');
const assets = path.join(workspace, 'apps', 'web', 'dist', 'assets');
const destination = path.join(workspace, 'docs', 'design');
const fontDestination = path.join(destination, 'reference-assets');
const required = ['home-dom.html', 'home-desktop.png', 'home-mobile.png'];

for (const name of required) {
  if (!fs.existsSync(path.join(review, name))) throw new Error(`Capture the current interface before generating the reference: ${name}`);
}

const stylesheets = fs.readdirSync(assets).filter(name => name.endsWith('.css'));
if (stylesheets.length !== 1) throw new Error('Build the interface first; expected one production stylesheet.');
const tokens = fs.readFileSync(path.join(workspace, 'apps', 'web', 'src', 'styles', 'tokens.css'), 'utf8');
const stylesheet = fs.readFileSync(path.join(assets, stylesheets[0]), 'utf8');
const fontNames = [...new Set([...stylesheet.matchAll(/\/assets\/([\w-]+\.woff2)/g)].map(match => match[1]))];
if (!fontNames.length) throw new Error('The production stylesheet must include the self-hosted fonts.');
fs.mkdirSync(fontDestination, { recursive: true });
for (const name of fontNames) fs.copyFileSync(path.join(assets, name), path.join(fontDestination, name));
for (const font of ['geist', 'geist-mono']) {
  const license = path.join(workspace, 'apps', 'web', 'node_modules', '@fontsource-variable', font, 'LICENSE');
  fs.copyFileSync(license, path.join(fontDestination, `${font}-LICENSE.txt`));
}

const referenceStyles = `
.reference-notes { margin: 24px 40px; max-inline-size: 900px; scroll-margin-block-start: 96px; }
.reference-notes h2 { margin-block-end: 12px; }
.reference-notes p + p { margin-block-start: 12px; }
.reference-notes p { font-size: .875rem; line-height: 1.65; }
.reference-notes a { text-decoration: underline; }
.reference-notes code { font-family: var(--font-mono); }
@media (max-width: 767px) { .reference-notes { margin-inline: 20px; } }
`;
fs.writeFileSync(path.join(destination, 'preview.css'), `${tokens}\n${stylesheet.replaceAll('/assets/', 'reference-assets/')}\n${referenceStyles}`);

const notes = `<aside id="reference-notes" class="panel reference-notes" aria-labelledby="reference-notes-heading">
<h2 id="reference-notes-heading">Static design reference</h2>
<p>This is a snapshot of the implemented Fledge Home screen. Prices and holdings are fictional. Navigation links lead here; the reflection form is disabled and cannot save.</p>
<p>Run <code>pnpm dev:web</code> from the workspace root to use the working routes, lessons, search, and browser-local reflections. The API's cookie-session authentication is available separately and is not connected to this example.</p>
<p>See <a href="../../DESIGN.md">the design specification</a>, <a href="REFERENCES.md">source and fixture notes</a>, and <a href="VALIDATION.md">validation results</a>. Current captures: <a href="home-desktop.png">desktop</a> and <a href="home-mobile.png">phone</a>.</p>
</aside>`;
let markup = fs.readFileSync(path.join(review, 'home-dom.html'), 'utf8');
if (!markup.includes('id="main-content"') || !markup.includes('href="#reference-notes"')) throw new Error('Expected the sanitized Home capture.');
if (/<script\b|\son\w+=/i.test(markup)) throw new Error('The offline reference must not contain executable script.');
markup = markup.replace('<footer class="app-footer">', `${notes}<footer class="app-footer">`);
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="#f6f7f6">
<meta name="description" content="Offline reference for Fledge's implemented market-learning interface. Fictional data. Forms do not save.">
<title>Fledge | Design reference</title>
<link rel="stylesheet" href="preview.css">
</head>
<body>${markup}</body>
</html>
`;
fs.writeFileSync(path.join(destination, 'preview.html'), html);
for (const name of required.filter(name => name.endsWith('.png'))) fs.copyFileSync(path.join(review, name), path.join(destination, name));
console.log(`Updated the static Home reference, ${fontNames.length} local fonts with licenses, and both screenshots.`);
