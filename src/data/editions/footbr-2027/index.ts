import { isEditionManifest } from '../../editionCatalog';
import type { EditionCatalog } from '../../editionCatalog';
import type { InternationalCatalog } from '../../../engine/career/international';
import manifest from './manifest.json';

export const footbr2027 = isEditionManifest(manifest) ? manifest : null;
export const experimentalCatalogEnabled = import.meta.env.VITE_FOOTBR_EXPERIMENTAL_CATALOG !== 'false';

export async function loadFootbr2027(): Promise<EditionCatalog> {
  if (!footbr2027) throw new Error('Manifesto local do FootBR 2027 inválido.');
  const { default: catalog } = await import('./catalog.json');
  return { ...(catalog as Omit<InternationalCatalog, 'edition'>), edition: footbr2027 };
}
