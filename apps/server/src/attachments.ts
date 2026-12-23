import { BadRequestException } from '@nestjs/common';
import { MAX_IMAGE, MAX_TEXT, type Attachment } from '@office/contracts';

function image(extension: string, width: number, height: number) {
  if (!width || !height || width > 8000 || height > 8000)
    throw new BadRequestException('A imagem precisa ter de 1 a 8000 pixels em cada lado.');
  return extension;
}

function jpeg(b: Buffer) {
  let pos = 2;
  while (pos + 4 < b.length && b[pos++] === 0xff) {
    while (b[pos] === 0xff) pos++;
    if (pos + 3 > b.length) return;
    const marker = b[pos++]!;
    const length = b.readUInt16BE(pos);
    if (length < 2 || pos + length > b.length || marker === 0xda) return;
    if ([0xc0, 0xc1, 0xc2].includes(marker) && length >= 11)
      return image('jpg', b.readUInt16BE(pos + 5), b.readUInt16BE(pos + 3));
    pos += length;
  }
}

function webp(b: Buffer) {
  const size = b.readUInt32LE(16);
  if (b.readUInt32LE(4) !== b.length - 8 || size > b.length - 20) return;
  switch (b.toString('latin1', 12, 16)) {
    case 'VP8 ':
      if (size > 10 && b.readUIntBE(23, 3) === 0x9d012a)
        return image('webp', b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
      break;
    case 'VP8L': {
      if (size <= 5 || b[20] !== 0x2f) return;
      const bits = b.readUInt32LE(21);
      return image('webp', 1 + (bits & 16383), 1 + ((bits >>> 14) & 16383));
    }
    case 'VP8X':
      if (size !== 10 || (!b.includes('VP8 ', 30) && !b.includes('VP8L', 30))) return;
      return image('webp', 1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3));
  }
}

function doctypeEnd(text: string, start: number) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    let closing: string;
    if (char === '"' || char === "'") closing = char;
    else if (text.startsWith('<!--', i)) closing = '-->';
    else if (text.startsWith('<?', i)) closing = '?>';
    else {
      if (char === '[') depth++;
      if (char === ']' && depth > 0) depth--;
      if (char === '>' && depth === 0) return i + 1;
      continue;
    }
    const end = text.indexOf(closing, i + (closing === '-->' ? 4 : closing.length));
    if (end === -1) return -1;
    i = end + closing.length - 1;
  }
  return -1;
}

function isSvg(text: string) {
  // Avança pelo prólogo XML sem confundir exemplos no corpo do Markdown com a raiz.
  const prefix = /\s+|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|(<!DOCTYPE\s)/iy;
  let start = 0;
  let match;
  while ((match = prefix.exec(text))) {
    start = match[1] ? doctypeEnd(text, prefix.lastIndex) : prefix.lastIndex;
    if (start === -1) return false;
    prefix.lastIndex = start;
  }
  return /^<(?:[\w.-]+:)?svg(?=[\s/>])/i.test(text.slice(start));
}

function detect(b: Buffer) {
  if (b.length > MAX_IMAGE) return;
  if (b.length >= 57 && b.toString('hex', 0, 16) === '89504e470d0a1a0a0000000d49484452' &&
      b.includes('IDAT', 33))
    return image('png', b.readUInt32BE(16), b.readUInt32BE(20));
  if (b.length >= 4 && b.readUInt16BE() === 0xffd8) return jpeg(b);
  if (b.length >= 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return webp(b);
  if (b.length > MAX_TEXT) return;
  // Markdown e texto simples têm o mesmo formato no disco. O nome nunca decide o tipo.
  const text = b.toString('utf8');
  if (Buffer.from(text).equals(b) && !/[\x00-\x08\x0b\x0e-\x1f\x7f]|^\s*(?:%PDF-|GIF8[79]a)/i.test(text) && !isSvg(text)) return 'txt';
}

export function decodeAttachment({ base64 }: Attachment, position: number) {
  const content = Buffer.from(base64, 'base64');
  const extension = detect(content);
  if (!extension) throw new BadRequestException(`Anexo ${position + 1} inválido. Use PNG, JPEG ou WebP até 5 MB ou texto UTF-8 até 100 KB.`);
  return { position, extension, content };
}
