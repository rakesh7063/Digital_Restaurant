import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function asset(name: string) {
  return readFileSync(
    resolve(__dirname, '../../../../frontend/dining', name),
    'utf8',
  );
}
export const scanPage = asset('index.html');
export const menuScript = asset('menu.js');
export const menuStyle = asset('menu.css');
