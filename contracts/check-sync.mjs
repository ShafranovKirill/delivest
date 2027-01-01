import {readFileSync} from 'node:fs';
import {fileURLToPath, pathToFileURL} from 'node:url';

const paths = [
  new URL('./checkout-v1.json', import.meta.url),
  new URL('../server/contracts/checkout-v1.json', import.meta.url),
  new URL('../client/contracts/checkout-v1.json', import.meta.url),
  process.argv[2] ? pathToFileURL(process.argv[2]) : new URL('../../delivest-mobile/contracts/checkout-v1.json', import.meta.url),
];
const canonical = readFileSync(paths[0]);
for (const path of paths.slice(1)) {
  if (!canonical.equals(readFileSync(path))) {
    throw new Error(`Contract fixture differs: ${fileURLToPath(path)}`);
  }
}
console.log('Checkout v1 fixtures match');
