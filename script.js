'use strict';

/* ============================================================
 *  Tetris — игровое ядро
 *  Состояние хранится в данных (board[][]), DOM — только рендер.
 * ============================================================ */

const COLS = 10;
const ROWS = 20;

const COLORS = {
    I: '#31c7ef',
    J: '#5a65ad',
    L: '#ef7921',
    O: '#f7d308',
    S: '#42b642',
    T: '#ad4d9c',
    Z: '#ef2029',
};

/* ---------- Определения фигур ----------
 * Каждая фигура задана матрицей в стартовой ориентации.
 * Ось Y растёт вниз (экранная система координат).
 */
const SHAPES = {
    I: [
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
    ],
    J: [
        [1, 0, 0],
        [1, 1, 1],
        [0, 0, 0],
    ],
    L: [
        [0, 0, 1],
        [1, 1, 1],
        [0, 0, 0],
    ],
    O: [
        [1, 1],
        [1, 1],
    ],
    S: [
        [0, 1, 1],
        [1, 1, 0],
        [0, 0, 0],
    ],
    T: [
        [0, 1, 0],
        [1, 1, 1],
        [0, 0, 0],
    ],
    Z: [
        [1, 1, 0],
        [0, 1, 1],
        [0, 0, 0],
    ],
};

/** Поворот матрицы на 90° по часовой стрелке. */
function rotateCW(matrix) {
    const n = matrix.length;
    return matrix.map((row, i) => row.map((_, j) => matrix[n - 1 - j][i]));
}

/** PIECES[type][rot] — матрица фигуры для поворота 0..3. */
const PIECES = {};
/** PIECE_CELLS[type][rot] — список [col, row] занятых ячеек. */
const PIECE_CELLS = {};

for (const [type, matrix] of Object.entries(SHAPES)) {
    const states = [matrix];
    for (let i = 1; i < 4; i++) states.push(rotateCW(states[i - 1]));
    PIECES[type] = states;

    PIECE_CELLS[type] = states.map((m) => {
        const list = [];
        for (let r = 0; r < m.length; r++) {
            for (let c = 0; c < m[r].length; c++) {
                if (m[r][c]) list.push([c, r]);
            }
        }
        return list;
    });
}

/* ---------- Wall kicks (SRS) ----------
 * Таблицы SRS заданы в системе «Y вверх», здесь Y уже перевёрнут.
 */
const KICKS_JLSTZ = {
    '0>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '1>0': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '1>2': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '2>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '2>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '3>2': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '3>0': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '0>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
};

const KICKS_I = {
    '0>1': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    '1>0': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    '1>2': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
    '2>1': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    '2>3': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    '3>2': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    '3>0': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    '0>3': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
};

function getKicks(type, from, to) {
    if (type === 'O') return [[0, 0]];
    const key = `${from}>${to}`;
    const table = type === 'I' ? KICKS_I : KICKS_JLSTZ;
    return table[key] || [[0, 0]];
}

/* ---------- Параметры игры ---------- */

const DIFFICULTY = {
    easy: 1000,
    normal: 600,
    hard: 350,
};

const LOCK_DELAY = 500;       // мс до фиксации фигуры на месте
const MAX_LOCK_RESETS = 15;   // ограничение «затягивания»
const DAS = 150;              // задержка авто-сдвига, мс
const ARR = 45;               // скорость авто-сдвига, мс
const SOFT_DROP_INTERVAL = 45;
const LINE_SCORES = [0, 100, 300, 500, 800];

/* ---------- Состояние игры ---------- */

const state = {
    board: newBoard(),
    piece: null,
    next: null,
    hold: null,
    canHold: true,
    score: 0,
    lines: 0,
    level: 1,
    baseInterval: DIFFICULTY.normal,
    dropInterval: DIFFICULTY.normal,
    dropTimer: 0,
    lockTimer: 0,
    lockResets: 0,
    running: false,
    paused: false,
    over: false,
};

let bag = [];
let rafId = null;
let lastTime = 0;

/* ---------- Управление (DAS/ARR) ---------- */

const pressed = { left: false, right: false };
let heldDir = 0;
let dasTimer = 0;
let arrTimer = 0;
let softDrop = false;

/* ---------- DOM ---------- */

const boardEl = document.getElementById('board');
const nextEl = document.getElementById('next');
const holdEl = document.getElementById('hold');
const scoreEl = document.getElementById('score');
const levelEl = document.getElementById('level');
const linesEl = document.getElementById('lines');
const pauseOverlay = document.getElementById('pauseOverlay');
const gameoverOverlay = document.getElementById('gameoverOverlay');
const finalScoreEl = document.getElementById('finalScore');
const startOverlay = document.getElementById('startOverlay');

const cells = []; // cells[row][col]

function buildBoard() {
    boardEl.innerHTML = '';
    for (let y = 0; y < ROWS; y++) {
        cells[y] = [];
        for (let x = 0; x < COLS; x++) {
            const cell = document.createElement('div');
            cell.className = 'cell';
            boardEl.appendChild(cell);
            cells[y][x] = cell;
        }
    }
}

/* ---------- Логика поля ---------- */

function newBoard() {
    return Array.from({ length: ROWS }, () => new Array(COLS).fill(null));
}

/**
 * Проверка столкновения фигуры.
 * Ячейки выше поля (y < 0) допустимы — это зона появления.
 */
function collides(type, rot, px, py) {
    const list = PIECE_CELLS[type][rot];
    for (let i = 0; i < list.length; i++) {
        const x = px + list[i][0];
        const y = py + list[i][1];
        if (x < 0 || x >= COLS || y >= ROWS) return true;
        if (y >= 0 && state.board[y][x]) return true;
    }
    return false;
}

function nextFromBag() {
    if (bag.length === 0) {
        bag = Object.keys(SHAPES);
        for (let i = bag.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [bag[i], bag[j]] = [bag[j], bag[i]];
        }
    }
    return bag.pop();
}

function spawnPiece(type) {
    const size = PIECES[type][0].length;
    state.piece = {
        type,
        rot: 0,
        x: Math.floor((COLS - size) / 2),
        y: 0,
    };
    state.dropTimer = 0;
    state.lockTimer = 0;
    state.lockResets = 0;

    if (collides(type, 0, state.piece.x, state.piece.y)) gameOver();
}

function spawn() {
    const type = state.next;
    state.next = nextFromBag();
    renderPreview(nextEl, state.next);
    spawnPiece(type);
}

function move(dir) {
    const p = state.piece;
    if (!p) return false;
    if (!collides(p.type, p.rot, p.x + dir, p.y)) {
        p.x += dir;
        resetLock();
        return true;
    }
    return false;
}

function tryRotate(dir) {
    const p = state.piece;
    if (!p) return;
    const to = (p.rot + dir + 4) % 4;
    const kicks = getKicks(p.type, p.rot, to);

    for (let i = 0; i < kicks.length; i++) {
        const nx = p.x + kicks[i][0];
        const ny = p.y + kicks[i][1];
        if (!collides(p.type, to, nx, ny)) {
            p.rot = to;
            p.x = nx;
            p.y = ny;
            resetLock();
            return;
        }
    }
}

function resetLock() {
    const p = state.piece;
    if (!p || state.lockResets >= MAX_LOCK_RESETS) return;
    if (collides(p.type, p.rot, p.x, p.y + 1)) {
        state.lockTimer = 0;
        state.lockResets++;
    }
}

function hardDrop() {
    const p = state.piece;
    if (!p) return;
    while (!collides(p.type, p.rot, p.x, p.y + 1)) {
        p.y++;
    }
    lockPiece();
}

function lockPiece() {
    const p = state.piece;
    if (!p) return;

    let topOut = false;
    const list = PIECE_CELLS[p.type][p.rot];
    for (let i = 0; i < list.length; i++) {
        const x = p.x + list[i][0];
        const y = p.y + list[i][1];
        if (y < 0) {
            topOut = true;
            continue;
        }
        state.board[y][x] = p.type;
    }

    state.piece = null;
    state.canHold = true;

    const cleared = clearLines();
    if (cleared) awardLines(cleared);

    if (topOut) {
        gameOver();
        return;
    }
    spawn();
}

function clearLines() {
    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
        let full = true;
        for (let x = 0; x < COLS; x++) {
            if (!state.board[y][x]) {
                full = false;
                break;
            }
        }
        if (full) {
            state.board.splice(y, 1);
            state.board.unshift(new Array(COLS).fill(null));
            cleared++;
            y++; // повторно проверить тот же индекс
        }
    }
    return cleared;
}

function awardLines(n) {
    state.lines += n;
    state.level = Math.floor(state.lines / 10) + 1;
    state.dropInterval = Math.max(60, state.baseInterval * Math.pow(0.85, state.level - 1));
    addScore(LINE_SCORES[n] * state.level);
    updateHud();
}

function addScore(points) {
    state.score += points;
    scoreEl.textContent = state.score;
}

function updateHud() {
    scoreEl.textContent = state.score;
    levelEl.textContent = state.level;
    linesEl.textContent = state.lines;
}

function holdPiece() {
    if (!state.running || state.paused || state.over) return;
    if (!state.canHold || !state.piece) return;

    const current = state.piece.type;
    state.piece = null;

    if (state.hold) {
        const swapped = state.hold;
        state.hold = current;
        spawnPiece(swapped);
    } else {
        state.hold = current;
        spawn();
    }

    state.canHold = false;
    renderPreview(holdEl, state.hold);
}

/* ---------- Цикл игры ---------- */

function update(dt) {
    const p = state.piece;
    if (!p) return;

    handleHorizontal(dt);

    if (collides(p.type, p.rot, p.x, p.y + 1)) {
        state.dropTimer = 0;
        state.lockTimer += dt;
        if (state.lockTimer >= LOCK_DELAY) lockPiece();
        return;
    }

    state.lockTimer = 0;
    const interval = softDrop ? Math.min(state.dropInterval, SOFT_DROP_INTERVAL) : state.dropInterval;
    state.dropTimer += dt;

    let guard = 0;
    while (state.dropTimer >= interval && guard++ < 30) {
        state.dropTimer -= interval;
        if (collides(p.type, p.rot, p.x, p.y + 1)) break;
        p.y++;
    }
}

function handleHorizontal(dt) {
    if (heldDir === 0) return;

    if (dasTimer < DAS) {
        dasTimer += dt;
        if (dasTimer >= DAS) arrTimer = 0;
        return;
    }

    arrTimer += dt;
    let guard = 0;
    while (arrTimer >= ARR && guard++ < 10) {
        arrTimer -= ARR;
        if (!move(heldDir)) break;
    }
}

function loop(time) {
    rafId = requestAnimationFrame(loop);
    const dt = Math.min(time - lastTime, 100);
    lastTime = time;

    if (!state.running || state.paused || state.over) return;
    update(dt);
    render();
}

/* ---------- Рендер ---------- */

function render() {
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
            const cell = cells[y][x];
            cell.className = 'cell';
            cell.style.background = '';
            cell.style.borderColor = '';
        }
    }

    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
            const type = state.board[y][x];
            if (type) {
                const cell = cells[y][x];
                cell.classList.add('filled');
                cell.style.background = COLORS[type];
            }
        }
    }

    const p = state.piece;
    if (!p || state.over) return;

    const color = COLORS[p.type];
    const list = PIECE_CELLS[p.type][p.rot];

    // Призрак падающей фигуры
    let ghostY = p.y;
    while (!collides(p.type, p.rot, p.x, ghostY + 1)) ghostY++;

    for (let i = 0; i < list.length; i++) {
        const x = p.x + list[i][0];
        const y = ghostY + list[i][1];
        if (y >= 0 && y < ROWS && x >= 0 && x < COLS && !state.board[y][x]) {
            const cell = cells[y][x];
            cell.classList.add('ghost');
            cell.style.borderColor = color;
        }
    }

    for (let i = 0; i < list.length; i++) {
        const x = p.x + list[i][0];
        const y = p.y + list[i][1];
        if (y >= 0 && y < ROWS && x >= 0 && x < COLS) {
            const cell = cells[y][x];
            cell.classList.add('filled');
            cell.style.background = color;
        }
    }
}

function renderPreview(container, type) {
    container.innerHTML = '';
    const grid = [];
    const size = 4;

    for (let y = 0; y < size; y++) {
        const row = [];
        for (let x = 0; x < size; x++) {
            const cell = document.createElement('div');
            cell.className = 'mini-cell';
            container.appendChild(cell);
            row.push(cell);
        }
        grid.push(row);
    }

    if (!type) return;

    const matrix = PIECES[type][0];
    const n = matrix.length;
    const offX = Math.floor((size - n) / 2);
    const offY = Math.floor((size - n) / 2);

    for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
            if (matrix[r][c]) {
                const cell = grid[r + offY][c + offX];
                cell.classList.add('filled');
                cell.style.background = COLORS[type];
            }
        }
    }
}

/* ---------- Запуск / остановка ---------- */

function startGame(baseInterval) {
    state.baseInterval = baseInterval;
    state.board = newBoard();
    state.score = 0;
    state.lines = 0;
    state.level = 1;
    state.dropInterval = baseInterval;
    state.hold = null;
    state.canHold = true;
    state.piece = null;
    state.dropTimer = 0;
    state.lockTimer = 0;
    state.lockResets = 0;
    state.over = false;
    state.paused = false;
    state.running = true;

    bag = [];
    state.next = nextFromBag();

    pressed.left = false;
    pressed.right = false;
    heldDir = 0;
    dasTimer = 0;
    arrTimer = 0;
    softDrop = false;

    renderPreview(holdEl, null);
    renderPreview(nextEl, state.next);
    updateHud();

    pauseOverlay.classList.add('hidden');
    gameoverOverlay.classList.add('hidden');
    startOverlay.classList.add('hidden');

    spawn();
    render();

    lastTime = performance.now();
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
}

function gameOver() {
    state.over = true;
    state.running = false;
    cancelAnimationFrame(rafId);
    finalScoreEl.textContent = `Ваши очки: ${state.score}`;
    gameoverOverlay.classList.remove('hidden');
    render();
}

function togglePause() {
    if (!state.running || state.over) return;
    state.paused = !state.paused;
    pauseOverlay.classList.toggle('hidden', !state.paused);
    if (!state.paused) lastTime = performance.now();
}

/* ---------- Ввод ---------- */

const PREVENT_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space'];

window.addEventListener('keydown', (e) => {
    if (!state.running || state.over) return;
    if (PREVENT_KEYS.includes(e.code)) e.preventDefault();
    if (e.repeat) return;

    if (e.code === 'KeyP' || e.code === 'Escape') {
        togglePause();
        return;
    }
    if (state.paused) return;

    switch (e.code) {
        case 'ArrowLeft':
            pressed.left = true;
            heldDir = -1;
            move(-1);
            dasTimer = 0;
            arrTimer = 0;
            break;
        case 'ArrowRight':
            pressed.right = true;
            heldDir = 1;
            move(1);
            dasTimer = 0;
            arrTimer = 0;
            break;
        case 'ArrowDown':
            softDrop = true;
            break;
        case 'ArrowUp':
        case 'KeyX':
            tryRotate(1);
            break;
        case 'KeyZ':
            tryRotate(-1);
            break;
        case 'Space':
            hardDrop();
            break;
        case 'KeyC':
            holdPiece();
            break;
    }
});

window.addEventListener('keyup', (e) => {
    switch (e.code) {
        case 'ArrowLeft':
            pressed.left = false;
            if (heldDir === -1) {
                if (pressed.right) {
                    heldDir = 1;
                    dasTimer = 0;
                    arrTimer = 0;
                } else {
                    heldDir = 0;
                }
            }
            break;
        case 'ArrowRight':
            pressed.right = false;
            if (heldDir === 1) {
                if (pressed.left) {
                    heldDir = -1;
                    dasTimer = 0;
                    arrTimer = 0;
                } else {
                    heldDir = 0;
                }
            }
            break;
        case 'ArrowDown':
            softDrop = false;
            break;
    }
});

document.querySelectorAll('#startModal .button').forEach((btn) => {
    btn.addEventListener('click', () => {
        const base = DIFFICULTY[btn.dataset.diff] || DIFFICULTY.normal;
        startGame(base);
    });
});

document.getElementById('restartBtn').addEventListener('click', () => {
    startGame(state.baseInterval);
});

/* ---------- Инициализация ---------- */

buildBoard();
render();
renderPreview(nextEl, null);
renderPreview(holdEl, null);
