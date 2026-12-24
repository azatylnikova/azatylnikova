// Генерирует SVG-змейку, которая ест контрибуции от новых к старым.
// Запуск: GITHUB_USER=... node snake/generate.mjs
// Без токена (FAKE=1) рисует на случайных данных — для локальной проверки.
import { mkdirSync, writeFileSync } from "node:fs";

const USER = process.env.GITHUB_USER;
const OUT_DIR = "dist";

const CELL = 12; // размер клетки
const STEP = 16; // клетка + отступ
const PAD = 4;
const STEP_TIME = 0.12; // секунд на одну клетку
const PAUSE = 2; // пауза перед повтором, сек


const THEMES = {
  light: {
    file: "github-snake.svg",
    cells: ["#ebedf0", "#9be9a8", "#40c463", "#30a14e", "#216e39"],
    snake: "#F41F74",
  },
  dark: {
    file: "github-snake-dark.svg",
    cells: ["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353"],
    snake: "#F41F74",
  },
};

// Берём ту же страницу, из которой GitHub рисует график на профиле:
// там видно то же, что видят посетители (включая приватные, если они показаны).
async function fetchWeeks() {
  const res = await fetch(`https://github.com/users/${USER}/contributions`);
  if (!res.ok) throw new Error(`contributions page: ${res.status}`);
  const html = await res.text();
  const weeks = [];
  for (const [td] of html.matchAll(/<td[^>]*ContributionCalendar-day[^>]*>/g)) {
    const id = td.match(/id="contribution-day-component-(\d+)-(\d+)"/);
    const level = td.match(/data-level="(\d)"/);
    if (!id || !level) continue;
    const row = Number(id[1]);
    const col = Number(id[2]);
    (weeks[col] ??= []).push({ row, level: Number(level[1]) });
  }
  if (!weeks.length) throw new Error("no contribution cells found");
  return weeks.map((w) => w ?? []);
}

function fakeWeeks() {
  return Array.from({ length: 53 }, (_, c) =>
    Array.from({ length: c === 52 ? 3 : 7 }, (_, row) => ({
      row,
      level: c > 30 && Math.random() < 0.3 ? 1 + Math.floor(Math.random() * 4) : 0,
    }))
  );
}

// Путь змейки: колонки справа налево (новые недели первыми), змейкой вверх-вниз.
function buildPath(weeks) {
  const path = [];
  for (let c = weeks.length - 1, j = 0; c >= 0; c--, j++) {
    const days = [...weeks[c]].sort((a, b) => a.row - b.row);
    if (j % 2 === 0) days.reverse(); // самая правая колонка: снизу (сегодня) вверх
    for (const d of days) path.push({ col: c, row: d.row, level: d.level });
  }
  // обрезаем путь после последней (самой старой) контрибуции
  let last = -1;
  path.forEach((p, i) => p.level > 0 && (last = i));
  return path.slice(0, Math.max(last + 1, 1));
}

const pct = (t, total) => ((t / total) * 100).toFixed(4) + "%";
const cx = (col) => PAD + col * STEP + CELL / 2;
const cy = (row) => PAD + row * STEP + CELL / 2;

function render(weeks, path, theme) {
  const cols = weeks.length;
  const width = PAD * 2 + cols * STEP - (STEP - CELL);
  const height = PAD * 2 + 7 * STEP - (STEP - CELL);
  const travel = path.length * STEP_TIME;
  const total = travel + PAUSE;
  const eatenAt = new Map(path.map((p, i) => [`${p.col}:${p.row}`, i]));

  let css = "";
  let cells = "";

  weeks.forEach((days, col) =>
    days.forEach(({ row, level }) => {
      const x = PAD + col * STEP;
      const y = PAD + row * STEP;
      const key = `${col}:${row}`;
      let cls = "";
      if (level > 0 && eatenAt.has(key)) {
        const name = `c${col}_${row}`;
        const t = (eatenAt.get(key) + 1) * STEP_TIME;
        css += `@keyframes ${name}{0%,${pct(t - 0.001, total)}{fill:${theme.cells[level]}}${pct(t, total)},100%{fill:${theme.cells[0]}}}`;
        css += `.${name}{animation:${name} ${total}s linear infinite}`;
        cls = ` class="${name}"`;
      }
      cells += `<rect${cls} x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${theme.cells[level]}"/>`;
    })
  );

  // 4 сегмента: голова и хвост, каждый отстаёт на одну клетку
  const sizes = [CELL, CELL - 2, CELL - 4, CELL - 6];
  let snake = "";
  sizes.forEach((s, i) => {
    const name = `s${i}`;
    let frames = "";
    for (let k = 0; k <= path.length; k++) {
      const p = path[Math.min(Math.max(0, k - i), path.length - 1)];
      const at = k === path.length ? `${pct(k * STEP_TIME, total)},100%` : pct(k * STEP_TIME, total);
      frames += `${at}{transform:translate(${cx(p.col)}px,${cy(p.row)}px)}`;
    }
    css += `@keyframes ${name}{${frames}}.${name}{animation:${name} ${total}s linear infinite}`;
    snake += `<rect class="${name}" x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}" rx="${s / 3}" fill="${theme.snake}"/>`;
  });
  // змейка исчезает, когда доела, и появляется заново на старте
  css += `@keyframes sv{0%,${pct(travel, total)}{opacity:1}${pct(travel + 0.3, total)},100%{opacity:0}}.snake{animation:sv ${total}s linear infinite}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><style>${css}</style>${cells}<g class="snake">${snake}</g></svg>`;
}

const weeks = process.env.FAKE ? fakeWeeks() : await fetchWeeks();
const path = buildPath(weeks);
mkdirSync(OUT_DIR, { recursive: true });
for (const theme of Object.values(THEMES)) {
  writeFileSync(`${OUT_DIR}/${theme.file}`, render(weeks, path, theme));
}
console.log(`weeks: ${weeks.length}, path: ${path.length} steps`);
