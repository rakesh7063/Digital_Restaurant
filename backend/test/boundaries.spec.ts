import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import ts from 'typescript';

function allowed(file: string, path: string) {
  const target = posix
    .normalize(posix.join(posix.dirname(file), path))
    .split('/');
  const source = file.split('/');
  if (target[0] !== 'modules') return true;
  if (['common', 'database', 'config'].includes(source[0])) return false;
  return (
    source[1] === target[1] ||
    target.length === 2 ||
    (target.length === 3 && target[2] === 'index')
  );
}
test('rejects private cross-feature imports', () => {
  expect(allowed('modules/a/service.ts', '../b/private')).toBe(false);
  expect(allowed('common/x.ts', '../modules/b')).toBe(false);
  expect(allowed('modules/a/service.ts', '../b')).toBe(true);
});
test('features expose only index to other modules', () => {
  for (const name of readdirSync('src', {
    recursive: true,
    encoding: 'utf8',
  })) {
    const file = name.replaceAll('\\', '/');
    if (!file.endsWith('.ts')) continue;
    for (const item of ts.preProcessFile(readFileSync('src/' + file, 'utf8'))
      .importedFiles) {
      if (item.fileName.startsWith('.') && !allowed(file, item.fileName))
        throw new Error(file + ' imports ' + item.fileName);
    }
  }
});
