import { statSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it, vi } from 'vitest';
import { editionCatalogErrors, editionDatabaseVersion } from '../src/data/editionCatalog';
import { loadFootbr2027 } from '../src/data/editions/footbr-2027';
import { createSystems } from '../src/engine/career/bootstrap';
import { availableJobs, takeJob } from '../src/engine/career/board';
import { askingPrice, buyPlayer, nextSeason } from '../src/engine/career/career';
import { coachOf, setCoach } from '../src/engine/career/coach';
import { createInternationalCareer } from '../src/engine/career/international';
import { advanceCalendar } from '../src/engine/career/internationalCalendar';
import { editionFixtureCount, leagueCatalog, pyramidStartDate, regionalLeagueId, seasonDays } from '../src/engine/career/leagueCatalog';
import { canSell, signingInterest } from '../src/engine/career/market';
import { seasonComplete } from '../src/engine/career/progression';
import { prepareAiSponsors, signSponsor } from '../src/engine/career/sponsors';
import { allWorldLeagues, ownTeam, replaceTeams, worldTeams } from '../src/engine/career/world';
import type { Career } from '../src/engine/career/career';
import { decodeSave, encodeSave } from '../src/engine/save/save';
import { createAppServer } from '../server/http';

const ids = leagueCatalog.map(({ id }) => id);
const reload = (career: Career) => decodeSave(encodeSave({ career, progress: null, lastRound: null })).career;
const assetExists = (path: string) => statSync(join('public', path.slice(1)), { throwIfNoEntry: false })?.isFile() ?? false;

function managed(draft: Career) {
  const career = { ...draft, selectedTeamId: draft.league.teams[0].id };
  career.systems = createSystems(career);
  return signSponsor(prepareAiSponsors(setCoach(career, coachOf(career))), 'raiz');
}

afterEach(vi.unstubAllGlobals);

it('carrega o catálogo empacotado e as imagens locais sem chamar API', async () => {
  const request = vi.fn().mockRejectedValue(new Error('Sem conexão.'));
  vi.stubGlobal('fetch', request);
  const catalog = await loadFootbr2027();
  expect(editionCatalogErrors(catalog, assetExists)).toEqual([]);
  const career = createInternationalCareer(42, ids, catalog, { legacySpain: true });
  expect(career.source?.edition).toMatchObject({ status: 'provisional', clubCount: 302, playerCount: 7550 });
  expect(career.settings).toMatchObject({ startDate: pyramidStartDate, databaseVersion: editionDatabaseVersion, day: 0 });
  expect(allWorldLeagues(career).filter(({ id }) => id !== regionalLeagueId).map(({ id, teams }) => [id, teams.length]))
    .toEqual(leagueCatalog.map(({ id, participants }) => [id, participants]));
  expect(leagueCatalog.reduce((total, definition) => total + editionFixtureCount(definition, ids), 0)).toBe(4112);
  expect(worldTeams(career).every((club) => club.leagueId && club.squad.every((player) => player.currentTeamId === club.id))).toBe(true);
  expect(request).not.toHaveBeenCalled();
});

it('preserva clubes e elencos empacotados fora das divisões nacionais no save', async () => {
  const catalog = structuredClone(await loadFootbr2027());
  const clubs = catalog.leagues.find(({ leagueId }) => leagueId === 'BR-D')!.clubs.slice(0, 4).map((club) => ({
    ...club, id: `regional-${club.id}`, externalId: club.externalId + 10_000,
    players: club.players.map((player) => ({ ...player, id: `regional-${player.id}`, externalId: player.externalId + 1_000_000 })),
  }));
  catalog.leagues.push({ leagueId: regionalLeagueId, year: 2027, clubs });
  catalog.edition.regionalClubCount = clubs.length;
  catalog.edition.clubCount += clubs.length;
  catalog.edition.playerCount += clubs.reduce((sum, club) => sum + club.players.length, 0);
  expect(editionCatalogErrors(catalog)).toEqual([]);
  const career = reload(managed(createInternationalCareer(42, ['BR-D'], catalog)));
  const reserves = allWorldLeagues(career).find(({ id }) => id === regionalLeagueId)!;
  expect(reserves.schedule).toEqual([]);
  expect(reserves.teams.map((club) => club.identity?.catalogId)).toEqual(clubs.map(({ id }) => id));
  expect(reserves.teams[0].squad.map((player) => player.identity?.catalogId)).toEqual(clubs[0].players.map(({ id }) => id));
  expect(career.settings!.activeLeagueIds).toEqual(['BR-D']);
});

it('serve um escudo empacotado mesmo quando o SQLite de importação está indisponível', async () => {
  const imports = vi.fn(() => { throw new Error('SQLite indisponível.'); });
  const server = createAppServer(imports, 'public', 'teste');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const { port } = server.address() as AddressInfo;
    const image = await fetch(`http://127.0.0.1:${port}/escudos/footbr-2027/provisorio.png`, { headers: { 'x-footbr-desktop': 'teste' } });
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await image.arrayBuffer()).slice(0, 4)).toEqual(Uint8Array.of(137, 80, 78, 71));
    expect(imports).not.toHaveBeenCalled();
  } finally { server.close(); }
});

it('lista duplicidades, ligas incompletas, elencos, vínculos, dados e escudos inválidos', async () => {
  const catalog = structuredClone(await loadFootbr2027());
  const [first, second, third] = catalog.leagues[0].clubs;
  const duplicate = { ...first.players[0] };
  second.id = first.id;
  second.players[0] = duplicate;
  third.players = third.players.slice(0, 3);
  first.players[0].birthDate = '2003-02-29';
  first.players[0].position = 'Outro';
  first.image.displayUrl = '/escudos/footbr-2027/ausente.png';
  first.country = 'Portugal';
  catalog.assignments[duplicate.id] = 'clube-inexistente';
  catalog.leagues[1].clubs.pop();
  catalog.leagues.pop();
  const errors = editionCatalogErrors(catalog, assetExists).join('\n');
  for (const message of ['ID de clube duplicado', 'Jogador duplicado', '18 a 60 jogadores', 'nascimento inválido', 'posição inválida',
    'arquivo de imagem ausente', 'incompatível com BR-A', 'Vínculo não resolvido', 'esperados 20 clubes', 'Competição ausente: ARG-1']) {
    expect(errors).toContain(message);
  }
  expect(() => createInternationalCareer(42, ['BR-A'], catalog)).toThrow('Catálogo FootBR 2027 inválido');
});

it('rejeita demonstração rotulada como oficial e respeita os atributos e a idade no corte', async () => {
  const catalog = structuredClone(await loadFootbr2027());
  expect(editionCatalogErrors({ ...catalog, edition: { ...catalog.edition, status: 'official' } })).not.toHaveLength(0);
  catalog.edition.referenceDate = '2027-03-15';
  const club = catalog.leagues[0].clubs[0];
  const [before, after, clubTarget, playerTarget] = club.players;
  before.id = 'constructor';
  before.birthDate = '2003-03-15';
  after.birthDate = '2003-03-16';
  const frozen = { attack: 73, midfield: 73, defense: 73, goalkeeping: 73, speed: 73, passing: 73, finishing: 73, stamina: 73 };
  before.initial = { attributes: frozen, potential: 90 };
  club.targetOverall = 62;
  delete clubTarget.initial;
  playerTarget.initial = { targetOverall: 78 };
  const one = createInternationalCareer(42, ['BR-A'], catalog);
  const two = createInternationalCareer(43, ['BR-A'], catalog);
  const players = one.league.teams[0].squad;
  expect(players[0]).toMatchObject({ age: 24, overall: 73, attributes: frozen, potential: 90, identity: { catalogId: 'constructor' } });
  expect(players[1].age).toBe(23);
  expect(players[2].overall).toBe(62);
  expect(players[3].overall).toBe(78);
  expect(players).toEqual(two.league.teams[0].squad);
  expect(one.seed).not.toBe(two.seed);
  players[0].attributes.stamina = 1;
  expect(two.league.teams[0].squad[0].attributes.stamina).toBe(73);
  expect(frozen.stamina).toBe(73);
});

it('negocia com clube estrangeiro, muda de país e preserva o catálogo e a origem do save', async () => {
  const catalog = await loadFootbr2027();
  const initial = managed(createInternationalCareer(43, ['BR-A', 'POR-1'], catalog));
  const seller = worldTeams(initial).find((team) => team.countryId === 'ARG')!;
  const player = seller.squad.find((candidate) => canSell(seller, candidate))!;
  const original = catalog.leagues.find(({ leagueId }) => leagueId === 'ARG-1')!.clubs[0].players.map(({ id }) => id);
  const funded = replaceTeams(initial, [{ ...ownTeam(initial), budget: 30_000_000 }]);
  const bought = buyPlayer(funded, player.id, askingPrice(player), signingInterest(player, ownTeam(funded), seller).salary, 3, 1);
  expect(ownTeam(bought).squad.find(({ id }) => id === player.id)?.currentTeamId).toBe(initial.selectedTeamId);
  const fresh = createInternationalCareer(44, ['BR-A', 'POR-1'], catalog);
  expect(worldTeams(fresh).find(({ id }) => id === seller.id)?.squad.some(({ id }) => id === player.id)).toBe(true);
  expect(catalog.leagues.find(({ leagueId }) => leagueId === 'ARG-1')!.clubs[0].players.map(({ id }) => id)).toEqual(original);
  const advanced = advanceCalendar(bought, 195, true);
  const experienced = setCoach(advanced, { ...coachOf(advanced), reputation: 90, integrity: 85 });
  const offer = availableJobs(experienced).find((team) => team.countryId === 'POR');
  expect(offer).toBeDefined();
  const moved = reload(takeJob(experienced, offer!.id));
  expect(ownTeam(moved).countryId).toBe('POR');
  expect(coachOf(moved).finances).toEqual(coachOf(experienced).finances);
  expect(moved.source?.edition).toEqual(catalog.edition);
  expect(moved.systems.transfers.some(({ playerId }) => playerId === player.id)).toBe(true);
});

it('preserva cinco temporadas internacionais e a leitura v3 anterior', async () => {
  const catalog = await loadFootbr2027();
  let career = managed(createInternationalCareer(2026, ids, catalog, { legacySpain: true }));
  const young = worldTeams(career).flatMap((club) => club.squad).find(({ age }) => age === 18)!;
  for (let season = 1; season <= 5; season++) {
    career = advanceCalendar(career, seasonDays - 1, true);
    expect(seasonComplete(career)).toBe(true);
    career = nextSeason(career, true);
  }
  const restored = reload(career);
  expect(restored.season).toBe(6);
  expect(restored.source?.edition).toEqual(catalog.edition);
  expect(restored.systems.calendarHistory?.filter(({ id }) => ids.includes(id))).toHaveLength(55);
  const players = worldTeams(restored).flatMap((club) => club.squad);
  expect(new Set(players.map(({ id }) => id)).size).toBe(players.length);
  expect(players.find(({ id }) => id === young.id)?.age).toBe(23);
  const legacy = reload(managed(createInternationalCareer(42, ['GER-1'])));
  expect(legacy.settings?.databaseVersion).toBe(1);
  expect(legacy.source).toBeUndefined();
}, 180_000);
