import { gzipSync, gunzipSync, strToU8, strFromU8 } from 'fflate';
import { maxSaveBytes } from '../../engine/save/save';

const prefix = 'footbr:gzip:1:';
const livePrefix = 'footbr:live:1:';
const maxLiveProgress = 250_000;
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let value = 0xffff_ffff;
  for (const byte of bytes) value = (value >>> 8) ^ crcTable[(value ^ byte) & 255];
  return (value ^ 0xffff_ffff) >>> 0;
}

/** Apenas o armazenamento local é comprimido; a exportação continua sendo JSON. */
export function encodeStoredSave(raw: string, dense = false): string {
  const bytes = strToU8(raw);
  if (bytes.length > maxSaveBytes) throw new Error('Save muito grande para armazenamento local.');
  const zipped = gzipSync(bytes, { level: dense ? 4 : 1 });
  let binary = '';
  for (let offset = 0; offset < zipped.length; offset += 8192) binary += String.fromCharCode(...zipped.subarray(offset, offset + 8192));
  const stored = prefix + btoa(binary);
  if (stored.length > maxSaveBytes) throw new Error('Save muito grande para armazenamento local.');
  return stored;
}
export function encodeStoredLiveSave(base: string, baseBytes: number, progress: unknown): string {
  const serialized = JSON.stringify(progress);
  const header = livePrefix + serialized;
  if (header.length > maxLiveProgress || header.length + 1 + base.length > maxSaveBytes
    || baseBytes - 'null'.length + strToU8(serialized).length > maxSaveBytes) {
    throw new Error('Partida em andamento excede o limite do save.');
  }
  return header + '\n' + base;
}
export function decodeStoredSave(stored: string): string {
  if (stored.length > maxSaveBytes) throw new Error('Save armazenado muito grande.');
  if (stored.startsWith(livePrefix)) {
    const end = stored.indexOf('\n', livePrefix.length);
    const base = stored.slice(end + 1);
    if (end < 0 || end > maxLiveProgress || !base.startsWith(prefix)) throw new Error('Partida em andamento corrompida.');
    const envelope = JSON.parse(decodeStoredSave(base));
    envelope.data.progress = JSON.parse(stored.slice(livePrefix.length, end));
    return JSON.stringify(envelope);
  }
  if (!stored.startsWith(prefix)) return stored; // Slots das versões anteriores.
  try {
    const binary = atob(stored.slice(prefix.length));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    if (bytes.length < 18) throw new Error('Dados incompletos.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const expected = view.getUint32(bytes.length - 4, true);
    if (expected > maxSaveBytes) throw new Error('Tamanho descompactado inválido.');
    const result = gunzipSync(bytes, { out: new Uint8Array(expected) });
    if (result.length !== expected || crc32(result) !== view.getUint32(bytes.length - 8, true)) throw new Error('Integridade inválida.');
    return strFromU8(result);
  } catch { throw new Error('O save armazenado está corrompido ou excede o limite.'); }
}
