import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { decodeAttachment } from '../dist/attachments.js';

function decode(text) {
  return decodeAttachment({ name: 'guia.txt', base64: Buffer.from(text).toString('base64') }, 0);
}

test('recusa SVG após DOCTYPE com declarações internas, comentários e aspas', () => {
  const xml = `<?xml version="1.0"?><!-- início -->
    <!DOCTYPE svg [<!-- ]> --> <!ENTITY exemplo "]>"> <!ENTITY outro '>'>]>
    <ns:svg/>`;
  assert.throws(() => decode(xml), /Anexo 1 inválido/);
  assert.equal(decode('Exemplo de raiz: <svg/>').extension, 'txt');
});

test('valida prólogos incompletos de 100 KB em até um segundo', () => {
  // Um loop bloqueado no validador também impediria o timeout do node:test.
  execFileSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    import { decodeAttachment } from './dist/attachments.js';
    const cases = [
      ['<!DOCTYPE ', '[]'],
      ['<!DOCTYPE ', '['],
      ['<!DOCTYPE "', 'a'],
      ["<!DOCTYPE '", 'a'],
      ['<!--', 'a'],
      ['<?', 'a'],
    ];
    for (const [prefix, fill] of cases) {
      const text = prefix.padEnd(100 * 1024, fill);
      const base64 = Buffer.from(text).toString('base64');
      assert.equal(decodeAttachment({ name: 'guia.txt', base64 }, 0).extension, 'txt');
    }
  `], { cwd: new URL('../', import.meta.url), timeout: 1000, killSignal: 'SIGKILL' });
});
