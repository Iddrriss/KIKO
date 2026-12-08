const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const extension = path.join(root, 'extension');
const manifestPath = path.join(extension, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const errors = [];

const extensionFiles = [manifest.action?.default_popup, manifest.background?.service_worker];
for (const value of Object.values(manifest.icons || {})) extensionFiles.push(value);
for (const value of Object.values(manifest.action?.default_icon || {})) extensionFiles.push(value);
for (const scriptGroup of manifest.content_scripts || []) extensionFiles.push(...(scriptGroup.js || []));

for (const relativePath of new Set(extensionFiles.filter(Boolean))) {
  const absolutePath = path.resolve(extension, relativePath);
  if (!absolutePath.startsWith(extension + path.sep) || !fs.existsSync(absolutePath)) {
    errors.push(`Manifest file is missing or outside extension/: ${relativePath}`);
  }
}

const storeListing = fs.readFileSync(path.join(root, 'STORE_LISTING.md'), 'utf8');
const listedVersion = storeListing.match(/^\s*-\s*\*\*Version:\*\*\s+`([^`]+)`/m)?.[1];
if (listedVersion !== manifest.version) {
  errors.push(`STORE_LISTING.md version (${listedVersion || 'missing'}) does not match manifest (${manifest.version}).`);
}

const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
for (const instruction of ['chrome://extensions', 'Developer mode', 'Load unpacked', 'extension/']) {
  if (!readme.includes(instruction)) errors.push(`README.md is missing the install instruction: ${instruction}`);
}

if (errors.length) {
  for (const error of errors) console.error(`FAIL ${error}`);
  process.exitCode = 1;
} else {
  console.log(`Release metadata and extension package are consistent (v${manifest.version}).`);
}
