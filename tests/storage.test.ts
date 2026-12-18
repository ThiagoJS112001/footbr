import { describe, expect, it, vi } from 'vitest';
import { createCareer } from '../src/engine/career/career';
import { encodeSave, maxSaveBytes } from '../src/engine/save/save';
import { decodeStoredSave, encodeStoredLiveSave, encodeStoredSave } from '../src/ui/store/saveStorage';
import { deleteSlot } from '../src/ui/store/saveSlots';

describe('armazenamento de carreiras longas', () => {
  it('comprime um save real e recupera o JSON original, incluindo acentos', () => {
    const career = createCareer(42);
    career.selectedTeamId = career.league.teams[0].id;
    const raw = encodeSave({ career, lastRound: null, progress: null });
    const stored = encodeStoredSave(raw);
    expect(stored.length).toBeLessThan(raw.length * .4);
    expect(decodeStoredSave(stored) === raw).toBe(true);
    expect(decodeStoredSave(raw) === raw).toBe(true);
  });
  it('rejeita corrupção e tamanho de saída excessivo antes de alocar a descompressão', () => {
    const stored = encodeStoredSave('{"mensagem":"São João, promoção e confiança"}');
    const pieces = stored.split(':');
    const bytes = Uint8Array.from(atob(pieces[3]), (c) => c.charCodeAt(0));
    bytes[bytes.length - 8] ^= 255;
    expect(() => decodeStoredSave(pieces.slice(0, 3).join(':') + ':' + btoa(String.fromCharCode(...bytes)))).toThrow('corrompido');
    new DataView(bytes.buffer).setUint32(bytes.length - 4, maxSaveBytes + 1, true);
    expect(() => decodeStoredSave(pieces.slice(0, 3).join(':') + ':' + btoa(String.fromCharCode(...bytes)))).toThrow('limite');
  });
  it('aplica ao progresso ao vivo o mesmo limite na escrita e na leitura', () => {
    const raw = '{"version":5,"data":{"progress":null}}';
    const base = encodeStoredSave(raw);
    const progress = { minute: 12 };
    expect(JSON.parse(decodeStoredSave(encodeStoredLiveSave(base, raw.length, progress))).data.progress).toEqual(progress);
    expect(() => encodeStoredLiveSave(base, raw.length, 'x'.repeat(250_000))).toThrow('limite');
    expect(() => encodeStoredLiveSave(base, maxSaveBytes, progress)).toThrow('limite');
  });

  it('exclui somente o arquivo selecionado na ponte do desktop', () => {
    const files = new Map([[0, 'automático'], [2, 'manual']]);
    const deleteSave = vi.fn((slot: number) => { files.delete(slot); });
    vi.stubGlobal('window', { footbrDesktop: { deleteSave, readSave: (slot: number) => files.get(slot) ?? null } });
    try {
      expect(() => deleteSlot(4)).toThrow('Slot inválido');
      expect(deleteSave).not.toHaveBeenCalled();
      deleteSlot(2);
      expect(deleteSave).toHaveBeenCalledExactlyOnceWith(2);
      expect([...files]).toEqual([[0, 'automático']]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
