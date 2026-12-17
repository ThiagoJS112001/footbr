import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = join(root, 'src/data/editions/footbr-2027');
const manifestFile = join(directory, 'manifest.json');
const catalogFile = join(directory, 'catalog.json');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));

const { outputFiles: [engine] } = await build({
  stdin: { resolveDir: root, contents: `
    export { editionCatalogErrors } from './src/data/editionCatalog.ts';
    export { defaultSimulation } from './src/data/catalog.ts';
    export { createInternationalCareer } from './src/engine/career/international.ts';
    export { allWorldLeagues } from './src/engine/career/world.ts';
    export { countryOf, leagueCatalog, regionalLeagueId } from './src/engine/career/leagueCatalog.ts';
  ` },
  bundle: true, format: 'esm', platform: 'node', write: false,
});
const { editionCatalogErrors, defaultSimulation, createInternationalCareer, allWorldLeagues, countryOf, leagueCatalog, regionalLeagueId }
  = await import(`data:text/javascript;base64,${Buffer.from(engine.contents).toString('base64')}`);

function generate(manifest) {
  if (manifest.status !== 'provisional') throw new Error('A geração fictícia requer um manifesto provisório.');
  const ids = leagueCatalog.map(({ id }) => id);
  const world = createInternationalCareer(manifest.initialSeed, ids);
  const createdAt = `${manifest.referenceDate}T00:00:00Z`;
  const year = Number(manifest.referenceDate.slice(0, 4));
  const noImage = { sourceUrl: null, displayUrl: null, license: null };
  let nextClubId = 0;
  const leagues = allWorldLeagues(world).filter(({ id }) => id !== regionalLeagueId).map((league) => ({
    leagueId: league.id,
    year: ['BR', 'ARG'].includes(league.teams[0].countryId) ? year : year - 1,
    clubs: league.teams.map((team) => {
      const externalId = ++nextClubId;
      const id = `${league.id}-${externalId}`;
      return {
        id, externalId, name: team.name, provider: 'demo', rosterKind: 'demo', updatedAt: createdAt,
        shortName: null, country: countryOf(team.countryId).name, city: team.city, state: team.state, region: team.region,
        stadium: team.stadium.name ?? null, capacity: team.stadium.capacity,
        image: { ...noImage, displayUrl: '/escudos/footbr-2027/provisorio.png', license: 'Arte fictícia criada para o catálogo de teste do FootBR.' },
        players: team.squad.map((player, index) => ({
          id: `${id}-${index + 1}`, externalId: externalId * 100 + index + 1, name: player.name,
          age: player.age, birthDate: `${year - player.age}-01-01`, nationality: player.nationality,
          position: player.primaryPosition, number: index + 1, image: noImage,
          initial: { attributes: player.attributes, potential: player.potential },
        })),
      };
    }),
  }));
  return { id: `${manifest.id}-v${manifest.catalogVersion}`, createdAt, simulation: defaultSimulation, assignments: {}, leagues };
}

function prepare(input) {
  const { edition, leagues, seasons, leagueIdsBySeasonId, assignments = {}, ...fields } = input;
  const entries = leagues ?? seasons?.map(({ id, year, clubs }) => ({ leagueId: leagueIdsBySeasonId?.[id], year, clubs }));
  if (!edition || !Array.isArray(entries) || !assignments || typeof assignments !== 'object' || Array.isArray(assignments)) {
    throw new Error('Informe edition, assignments e leagues ou seasons com leagueIdsBySeasonId.');
  }
  const catalog = {
    id: fields.id ?? `${edition.id}-v${edition.catalogVersion}`,
    createdAt: fields.createdAt ?? new Date().toISOString(), simulation: fields.simulation ?? defaultSimulation, assignments,
    leagues: entries.map((entry) => ({ ...entry, clubs: entry.clubs.map((club) => ({
      ...club, players: club.players.filter((player) => !Object.hasOwn(assignments, player.id) || assignments[player.id] === club.id),
    })) })),
  };
  return { edition, catalog };
}

function countCatalog(edition, catalog) {
  const clubs = catalog.leagues.flatMap(({ clubs }) => clubs);
  const regional = catalog.leagues.find(({ leagueId }) => leagueId === regionalLeagueId);
  return { ...edition, competitions: catalog.leagues.filter(({ leagueId }) => leagueId !== regionalLeagueId).map(({ leagueId }) => leagueId),
    regionalClubCount: regional?.clubs.length, clubCount: clubs.length,
    playerCount: clubs.reduce((total, club) => total + club.players.length, 0) };
}

function validate(edition, catalog) {
  const input = { ...catalog, edition };
  const errors = editionCatalogErrors(input, (path) => statSync(join(root, 'public', path.slice(1)), { throwIfNoEntry: false })?.isFile() ?? false);
  if (errors.length) throw new Error(`Catálogo inválido (${errors.length} problema(s)).\n${errors.map((error) => `- ${error}`).join('\n')}`);
  createInternationalCareer(edition.initialSeed, edition.competitions, input);
  console.log(`${edition.name} (${edition.status}, v${edition.catalogVersion}) · ${edition.competitions.length} ligas · ${edition.clubCount} clubes · ${edition.playerCount} jogadores`);
}

function write(edition, { leagues, ...catalog }) {
  const header = JSON.stringify(catalog, null, 2).slice(0, -2);
  const entries = leagues.map(({ leagueId, year, clubs }) =>
    `    { "leagueId": ${JSON.stringify(leagueId)}, "year": ${year}, "clubs": [\n${clubs.map((club) => `      ${JSON.stringify(club)}`).join(',\n')}\n    ] }`);
  writeFileSync(catalogFile, `${header},\n  "leagues": [\n${entries.join(',\n')}\n  ]\n}\n`);
  writeFileSync(manifestFile, `${JSON.stringify(edition, null, 2)}\n`);
}

try {
  const [command, input] = process.argv.slice(2);
  if (command === 'validate') validate(read(manifestFile), read(catalogFile));
  else if (command === 'generate') {
    const existing = read(manifestFile);
    const catalog = generate(existing);
    const edition = countCatalog(existing, catalog);
    validate(edition, catalog);
    write(edition, catalog);
  } else if (command === 'prepare' && input) {
    const { edition: metadata, catalog } = prepare(read(input));
    const edition = countCatalog(metadata, catalog);
    validate(edition, catalog);
    write(edition, catalog);
  } else throw new Error('Use npm run catalog -- generate, validate ou prepare <arquivo.json>.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
