export const pyramidCupDates = {
  state: [9, 16],
  national: [58, 115, 158, 213, 269, 337],
  firstContinental: [47, 148, 285],
  secondContinental: [68, 220, 292],
} as const;

const cupDates = Object.values(pyramidCupDates).flat();

/** Distribui as datas preservando três dias entre partidas e as datas reservadas às copas. */
export function pyramidDates(count: number, start: number, end: number, pause?: readonly [number, number], continentalOnly = false): number[] {
  const reserved = continentalOnly ? [...pyramidCupDates.firstContinental, ...pyramidCupDates.secondContinental] : cupDates;
  const available = Array.from({ length: end - start + 1 }, (_, index) => start + index)
    .filter((day) => (!pause || day < pause[0] || day > pause[1]) && !reserved.some((cup) => Math.abs(day - cup) < 3));
  const latest: number[] = [];
  for (const day of [...available].reverse()) {
    if (!latest.length || latest.at(-1)! - day >= 3) latest.push(day);
  }
  if (latest.length < count) throw new Error('O calendário não comporta todas as rodadas.');
  const selected: number[] = [];
  for (let index = 0; index < count; index++) {
    const lower = selected.length ? selected.at(-1)! + 3 : start;
    const upper = latest[count - index - 1];
    const ideal = start + index * (end - start) / Math.max(1, count - 1);
    const day = available.filter((date) => date >= lower && date <= upper)
      .reduce((best, date) => Math.abs(date - ideal) < Math.abs(best - ideal) ? date : best, Infinity);
    selected.push(day);
  }
  return selected;
}
