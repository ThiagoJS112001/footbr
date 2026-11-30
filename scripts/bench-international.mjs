import { spawn } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const url = process.env.FOOTBR_BENCH_URL ?? 'http://localhost:5173/';
const executable = process.env.FOOTBR_BENCH_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = await mkdtemp(join(tmpdir(), 'footbr-benchmark-'));
const browser = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run', '--enable-precise-memory-info', '--js-flags=--expose-gc',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, url],
  { windowsHide: true, stdio: 'ignore' });
let launchError;
browser.once('error', (error) => { launchError = error; });

async function retry(operation) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (launchError) throw launchError;
    try { const result = await operation(); if (result) return result; } catch { /* O navegador ainda está inicializando. */ }
    await delay(150);
  }
  throw new Error('O navegador não disponibilizou a página para o benchmark.');
}

async function measure(ids) {
  const loadedStore = performance.getEntriesByType('resource').findLast((entry) => new URL(entry.name).pathname === '/src/ui/store/gameStore.ts');
  const { useGameStore, careerOf } = await import(loadedStore?.name ?? '/src/ui/store/gameStore.ts');
  const { advanceCalendar } = await import('/src/engine/career/internationalCalendar.ts');
  const { simulateCareerEvent, seasonComplete } = await import('/src/engine/career/progression.ts');
  const { encodeSave, decodeSave } = await import('/src/engine/save/save.ts');
  const { encodeStoredSave, decodeStoredSave } = await import('/src/ui/store/saveStorage.ts');
  const { worldLeagues } = await import('/src/engine/career/world.ts');
  const state = useGameStore.getState;
  state().startNewGame(2026, ids);
  state().selectTeam(state().league.teams[0].id);
  state().sponsor('raiz');
  const initial = careerOf(state());
  const sample = advanceCalendar(initial, 154, true);
  const now = performance.now.bind(performance);
  const since = (start) => Math.round((now() - start) * 10) / 10;
  let start = now();
  simulateCareerEvent(sample, null);
  const roundMs = since(start);
  start = now();
  advanceCalendar(sample, sample.settings.day + 28, true);
  const monthMs = since(start);
  start = now();
  const completed = advanceCalendar(initial, 363, true);
  const seasonMs = since(start);
  if (!seasonComplete(completed)) throw new Error('A edição não foi completada.');
  const fixtures = worldLeagues(completed).reduce((count, league) => count + league.schedule.flatMap((round) => round.matches).length, 0);
  const json = encodeSave({ career: completed, progress: null, lastRound: null });
  const compressed = encodeStoredSave(json, true);
  start = now();
  const career = decodeSave(decodeStoredSave(compressed)).career;
  const loadMs = since(start);
  useGameStore.setState(career);
  start = now();
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { observer.disconnect(); reject(new Error('O Mercado não foi renderizado.')); }, 4_000);
    const observer = new MutationObserver(() => {
      const title = document.querySelector('main h1');
      if (title?.textContent !== 'Mercado') return;
      title.getBoundingClientRect();
      clearTimeout(timeout);
      observer.disconnect();
      resolve();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    state().navigate('market');
  });
  const marketMs = since(start);
  const heapMiB = +(performance.memory.usedJSHeapSize / 2 ** 20).toFixed(1);
  const { readSlot, readSlotData, writeSlot } = await import('/src/ui/store/saveSlots.ts');
  const info = { teamName: career.league.teams.find((team) => team.id === career.selectedTeamId).name, leagueName: career.league.name, season: career.season };
  await Promise.all([0, 1, 2, 3].map((slot) => writeSlot(slot, compressed, info)));
  const slots = await Promise.all([0, 1, 2, 3].map((slot) => readSlotData(slot, readSlot(slot))));
  if (slots.some((data) => data !== compressed)) throw new Error('Os quatro slots não preservaram o save.');
  return { fixtures, roundMs, monthMs, seasonMs, heapMiB, jsonMiB: +(new TextEncoder().encode(json).length / 2 ** 20).toFixed(2), storageMiB: +(compressed.length / 2 ** 20).toFixed(2), loadMs, marketMs, slots: slots.length };
}

let socket;
try {
  const port = await retry(async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
  const page = await retry(async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(1_000) })).json()).find((entry) => entry.url === url));
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('DevTools não abriu a conexão.')), 5_000);
    socket.onopen = () => { clearTimeout(timeout); resolve(); };
    socket.onerror = () => { clearTimeout(timeout); reject(new Error('Falha na conexão DevTools.')); };
  });
  let serial = 0;
  const evaluate = (expression) => new Promise((resolve, reject) => {
    const id = ++serial;
    const timeout = setTimeout(() => reject(new Error('O benchmark excedeu 90 segundos por cenário.')), 90_000);
    const handler = ({ data }) => {
      const reply = JSON.parse(data);
      if (reply.id !== id) return;
      clearTimeout(timeout);
      socket.removeEventListener('message', handler);
      if (reply.error || reply.result.exceptionDetails) reject(new Error(reply.error?.message ?? reply.result.exceptionDetails.exception?.description ?? reply.result.exceptionDetails.text));
      else resolve(reply.result.result.value);
    };
    socket.addEventListener('message', handler);
    socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
  });
  await retry(() => evaluate('document.querySelector("h1") !== null'));
  await evaluate(`(async () => {
    const slots = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    const databases = await indexedDB.databases();
    if (slots.some((key) => key?.startsWith('footbr.save.')) || databases.some(({ name }) => name === 'footbr')) {
      throw new Error('O benchmark exige um perfil temporário sem saves do FootBR.');
    }
    return true;
  })()`);
  const brazil = ['BR-A', 'BR-B', 'BR-C'];
  const europe = ['ENG-1', 'ESP-1', 'ITA-1'];
  for (const [scenario, ids] of Object.entries({ A: brazil, B: [...brazil, ...europe], C: [...brazil, ...europe, 'GER-1', 'FRA-1', 'POR-1', 'ARG-1'] })) {
    await evaluate('if (typeof gc === "function") gc(); true');
    console.log(JSON.stringify({ scenario, ...await evaluate(`(${measure})(${JSON.stringify(ids)})`) }));
  }
} finally {
  socket?.close();
  browser.kill();
}
