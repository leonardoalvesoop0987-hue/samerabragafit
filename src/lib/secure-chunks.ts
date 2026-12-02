const DEFAULT_CHUNK_LIMIT_BYTES = 1800;

function utf8ByteLength(value: string): number {
  return encodeURIComponent(value).replace(/%[0-9A-F]{2}/gi, 'x').length;
}

export function splitSecureValue(value: string, limitBytes = DEFAULT_CHUNK_LIMIT_BYTES): string[] {
  if (!Number.isInteger(limitBytes) || limitBytes < 4) {
    throw new RangeError('O limite de fragmento deve ser um inteiro de pelo menos 4 bytes.');
  }

  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;

  for (const character of value) {
    const characterBytes = utf8ByteLength(character);
    if (characterBytes > limitBytes) {
      throw new RangeError('Um caractere excede o limite de armazenamento seguro.');
    }
    if (current && currentBytes + characterBytes > limitBytes) {
      parts.push(current);
      current = '';
      currentBytes = 0;
    }
    current += character;
    currentBytes += characterBytes;
  }

  if (current || parts.length === 0) parts.push(current);
  return parts;
}

export function secureValueByteLength(value: string): number {
  return utf8ByteLength(value);
}
