import type { InternationalCatalog } from '../engine/career/international';
import { leagueCatalog, leagueDefinition, legacyLeagueCatalog, pyramidFirstYear, regionalLeagueId } from '../engine/career/leagueCatalog';
import { regionOfState } from '../engine/career/brazil';
import { catalogImageUrl, isEditionImage, validateSimulation } from './catalog';
import type { SimulationConfig } from './catalog';

export interface EditionManifest {
  schemaVersion: 1;
  id: 'footbr-2027';
  name: string;
  status: 'provisional' | 'official';
  referenceDate: string;
  catalogVersion: number;
  initialSeed: number;
  clubCount: number;
  regionalClubCount?: number;
  playerCount: number;
  competitions: string[];
  origin: string;
  license: string | null;
}

export type EditionCatalog = InternationalCatalog & { edition: EditionManifest };
export const editionDatabaseVersion = 3;
export const legacyEditionDatabaseVersion = 2;
export const editionClubCount = leagueCatalog.reduce((total, league) => total + league.participants, 0);
export const legacyEditionClubCount = 202;
export const maxRegionalClubs = 160;
export const editionLabel = (edition: EditionManifest) => edition.status === 'provisional' ? `${edition.name} · Catálogo provisório` : edition.name;

const positions = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'];
const attributes = ['attack', 'midfield', 'defense', 'goalkeeping', 'speed', 'passing', 'finishing', 'stamina'];
const providers = ['api-football', 'demo', 'file'];
const countryIds = new Map(Object.entries({ brasil: 'BR', brazil: 'BR', england: 'ENG', inglaterra: 'ENG', spain: 'ESP', espana: 'ESP', espanha: 'ESP',
  italy: 'ITA', italia: 'ITA', germany: 'GER', deutschland: 'GER', alemanha: 'GER', france: 'FRA', franca: 'FRA', portugal: 'POR', argentina: 'ARG' }));
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim() && value.length <= 500;
const id = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const integer = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function ageOnDate(birthDate: string, referenceDate: string): number {
  return Number(referenceDate.slice(0, 4)) - Number(birthDate.slice(0, 4)) - Number(referenceDate.slice(5) < birthDate.slice(5));
}

function editionManifest(value: unknown, catalog: typeof leagueCatalog, count: number): value is EditionManifest {
  if (!record(value)) return false;
  const competitions = value.competitions;
  return value.schemaVersion === 1 && value.id === 'footbr-2027' && text(value.name)
    && (value.status === 'provisional' || value.status === 'official')
    && isCalendarDate(value.referenceDate) && value.referenceDate.startsWith('2027-03-')
    && integer(value.catalogVersion, 1, 1e9) && integer(value.initialSeed, 0, 0xffffffff)
    && (value.regionalClubCount === undefined || catalog === leagueCatalog && integer(value.regionalClubCount, 4, maxRegionalClubs))
    && value.clubCount === count + Number(value.regionalClubCount ?? 0)
    && integer(value.playerCount, Number(value.clubCount) * 18, Number(value.clubCount) * 60)
    && Array.isArray(competitions) && competitions.length === catalog.length && catalog.every(({ id }) => competitions.includes(id))
    && text(value.origin) && (value.license === null || text(value.license));
}
export const isEditionManifest = (value: unknown): value is EditionManifest => editionManifest(value, leagueCatalog, editionClubCount);
export const isLegacyEditionManifest = (value: unknown): value is EditionManifest => editionManifest(value, legacyLeagueCatalog, legacyEditionClubCount);

export function editionCatalogErrors(value: unknown, assetExists?: (path: string) => boolean): string[] {
  if (!record(value)) return ['Catálogo local inválido.'];
  const errors: string[] = [];
  const manifest = isEditionManifest(value.edition) ? value.edition : undefined;
  if (!manifest) errors.push('Metadados da edição inválidos. Confira versão, data de março de 2027, origem, ligas e contagens.');
  if (!id(value.id) || !text(value.createdAt) || !Number.isFinite(Date.parse(value.createdAt))) errors.push('ID ou data de criação do catálogo inválidos.');
  try { validateSimulation(value.simulation as SimulationConfig); } catch { errors.push('Configuração de simulação inválida.'); }
  if (!Array.isArray(value.leagues)) return [...errors, 'A lista de ligas está ausente.'];

  const leagues = new Set<string>();
  const clubs = new Set<string>();
  const externalClubs = new Set<string>();
  const players = new Map<string, string>();
  const externalPlayers = new Set<string>();
  const checkedAssets = new Map<string, boolean>();
  let playerCount = 0;
  const checkImage = (image: unknown, label: string) => {
    if (!record(image) || !(image.sourceUrl === null || text(image.sourceUrl) && catalogImageUrl(image.sourceUrl))
      || !(image.license === null || text(image.license))) {
      errors.push(`${label}: metadados de imagem inválidos.`);
      return;
    }
    if (image.displayUrl === null) return;
    if (!text(image.displayUrl) || !isEditionImage(image.displayUrl) || !text(image.license) || image.license.trim().length < 5) {
      errors.push(`${label}: a imagem precisa de um arquivo local da edição e informação de licença.`);
      return;
    }
    if (!assetExists) return;
    const path = image.displayUrl;
    if (!checkedAssets.has(path)) {
      checkedAssets.set(path, assetExists(path));
      if (!checkedAssets.get(path)) errors.push(`${label}: arquivo de imagem ausente (${path}).`);
    }
  };

  for (const entry of value.leagues) {
    const regional = record(entry) && entry.leagueId === regionalLeagueId;
    const definition = regional && manifest?.regionalClubCount
      ? { id: regionalLeagueId, country: 'BR', participants: manifest.regionalClubCount }
      : record(entry) && typeof entry.leagueId === 'string' ? leagueDefinition(entry.leagueId) : undefined;
    if (!record(entry) || !definition || !integer(entry.year, 1900, 2200) || !Array.isArray(entry.clubs)) {
      errors.push(`Competição inválida: ${record(entry) ? String(entry.leagueId) : 'sem ID'}.`);
      continue;
    }
    if (leagues.has(definition.id)) errors.push(`Competição duplicada: ${definition.id}.`);
    leagues.add(definition.id);
    if (entry.clubs.length !== definition.participants) errors.push(`${definition.id}: esperados ${definition.participants} clubes, recebidos ${entry.clubs.length}.`);
    if (definition.country === 'BR' && entry.year !== pyramidFirstYear) errors.push(`${definition.id}: a base brasileira deve corresponder à temporada de ${pyramidFirstYear}.`);
    for (const club of entry.clubs) {
      if (!record(club) || !id(club.id) || !text(club.name) || !Array.isArray(club.players)) {
        errors.push(`${definition.id}: clube com ID, nome ou elenco inválido.`);
        continue;
      }
      if (clubs.has(club.id)) errors.push(`ID de clube duplicado: ${club.id}.`);
      clubs.add(club.id);
      if (typeof club.provider !== 'string' || !providers.includes(club.provider)
        || typeof club.rosterKind !== 'string' || !['current', 'season-participants', 'demo'].includes(club.rosterKind)
        || !integer(club.externalId, 0, 1e12) || !text(club.updatedAt) || !Number.isFinite(Date.parse(club.updatedAt))
        || !['shortName', 'country', 'city', 'stadium'].every((key) => club[key] === null || text(club[key]))
        || !(club.capacity === null || integer(club.capacity, 0, 1e6)) || !(club.targetOverall === undefined || integer(club.targetOverall, 1, 99))) {
        errors.push(`${club.id}: dados do clube inválidos.`);
      }
      if (manifest?.status === 'official' && (club.provider === 'demo' || club.rosterKind !== 'current')) {
        errors.push(`${club.id}: a edição oficial exige um elenco confirmado na data de corte.`);
      }
      if (definition.country === 'BR' && (!text(club.state) || !regionOfState(club.state) || club.region !== regionOfState(club.state))) {
        errors.push(`${club.id}: informe a UF e a região brasileira correspondentes.`);
      }
      const country = typeof club.country === 'string' && countryIds.get(club.country.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
      if (country && country !== definition.country) errors.push(`${club.id}: país ${club.country} incompatível com ${definition.id}.`);
      const externalClub = `${String(club.provider)}:${String(club.externalId)}`;
      if (externalClubs.has(externalClub)) errors.push(`ID de origem de clube duplicado: ${externalClub}.`);
      externalClubs.add(externalClub);
      checkImage(club.image, club.id);
      if (!integer(club.players.length, 18, 60)) errors.push(`${club.id}: o elenco precisa de 18 a 60 jogadores.`);
      playerCount += club.players.length;
      for (const player of club.players) {
        if (!record(player) || !id(player.id) || !text(player.name)) {
          errors.push(`${club.id}: jogador com ID ou nome inválido.`);
          continue;
        }
        const owner = players.get(player.id);
        if (owner) errors.push(`Jogador duplicado: ${player.id} (${owner}, ${club.id}).`);
        players.set(player.id, club.id);
        const externalPlayer = `${String(club.provider)}:${String(player.externalId)}`;
        if (externalPlayers.has(externalPlayer)) errors.push(`ID de origem de jogador duplicado: ${externalPlayer}.`);
        externalPlayers.add(externalPlayer);
        if (!integer(player.externalId, 0, 1e12) || !(player.age === null || integer(player.age, 0, 200))
          || !(player.number === null || integer(player.number, 0, 10000)) || !(player.nationality === null || text(player.nationality))) {
          errors.push(`${player.id}: dados do jogador inválidos.`);
        }
        if (typeof player.position !== 'string' || !positions.includes(player.position)) errors.push(`${player.id}: posição inválida (${String(player.position)}).`);
        if (player.birthDate !== null && (!isCalendarDate(player.birthDate) || manifest && !integer(ageOnDate(player.birthDate, manifest.referenceDate), 16, 60))) {
          errors.push(`${player.id}: nascimento inválido ou idade fora de 16 a 60 anos no corte.`);
        }
        const initial = player.initial;
        if (initial !== undefined && (!record(initial) || !(initial.targetOverall === undefined || integer(initial.targetOverall, 1, 99))
          || !(initial.potential === undefined || integer(initial.potential, 1, 99))
          || initial.attributes !== undefined && (!record(initial.attributes) || !attributes.every((key) => record(initial.attributes) && integer(initial.attributes[key], 1, 99))))) {
          errors.push(`${player.id}: configuração de atributos iniciais inválida.`);
        }
        checkImage(player.image, player.id);
      }
    }
  }
  for (const { id } of leagueCatalog) if (!leagues.has(id)) errors.push(`Competição ausente: ${id}.`);
  if (manifest?.regionalClubCount && !leagues.has(regionalLeagueId)) errors.push(`Grupo de clubes ausente: ${regionalLeagueId}.`);
  if (!record(value.assignments)) errors.push('Os vínculos de transferências e empréstimos devem ser registrados em assignments.');
  else for (const [player, club] of Object.entries(value.assignments)) {
    if (!players.has(player) || players.get(player) !== club) errors.push(`Vínculo não resolvido no corte: ${player} → ${String(club)}.`);
  }
  if (manifest && (clubs.size !== manifest.clubCount || playerCount !== manifest.playerCount)) errors.push('As contagens da edição não correspondem ao catálogo.');
  return errors;
}
