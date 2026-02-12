const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const birdImg = new Image();
birdImg.src = 'kiwibird.png';
let birdReady = false;
birdImg.onload = () => {
  birdReady = true;
};
const balanceEl = document.getElementById('balance');
const multiplierEl = document.getElementById('multiplier');
const payoutEl = document.getElementById('payout');
const statusEl = document.getElementById('statusText');
const wagerInput = document.getElementById('wagerInput');
const betButton = document.getElementById('betButton');
const cashoutButton = document.getElementById('cashoutButton');

const GAME_WIDTH = 360;
const GAME_HEIGHT = 480;
const GROUND_HEIGHT = 70;
const PIPE_WIDTH = 64;
const PIPE_GAP = 140;
const PIPE_SPEED = 2.6;
const PIPE_SPAWN_INTERVAL = 1400;
const GRAVITY = 0.35;
const FLAP_STRENGTH = -6.5;
const MULTIPLIER_STEP = 0.1;
const HOUSE_EDGE = 0.04;

let gameState = {
  balance: 1000,
  wager: 10,
  roundState: 'idle',
  multiplier: 1.0,
  pipesPassed: 0,
  crashMultiplier: 1.0,
  crashPipeIndex: 1,
  countdown: 0,
  lastTime: 0,
  lastSpawn: 0,
  pipes: [],
  bloodSplashStart: 0,
  bloodSplashDuration: 450,
  bird: {
    x: 90,
    y: 200,
    radius: 14,
    velocity: 0
  },
  nextPipeIndex: 1
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function resizeCanvas() {
  const frame = canvas.parentElement;
  const rect = frame.getBoundingClientRect();
  const scale = Math.min(rect.width / GAME_WIDTH, rect.height / GAME_HEIGHT);
  canvas.style.width = `${GAME_WIDTH * scale}px`;
  canvas.style.height = `${GAME_HEIGHT * scale}px`;
}

function updateBalance() {
  balanceEl.textContent = gameState.balance.toFixed(2);
}

function updateHUD() {
  multiplierEl.textContent = `x${gameState.multiplier.toFixed(2)}`;
  const isActive = gameState.roundState === 'running' || gameState.roundState === 'countdown';
  const payout = isActive ? gameState.wager * gameState.multiplier : 0;
  payoutEl.textContent = payout.toFixed(2);
}

function setStatus(text) {
  statusEl.textContent = text;
}

function setButtons() {
  betButton.disabled = gameState.roundState !== 'idle';
  cashoutButton.disabled = gameState.roundState !== 'running';
  wagerInput.disabled = gameState.roundState !== 'idle';
}

function resetBird() {
  gameState.bird.x = 90;
  gameState.bird.y = 200;
  gameState.bird.velocity = 0;
}

function generateCrash() {
  const r = Math.random();
  const raw = (1 - HOUSE_EDGE) / r;
  const crash = Math.max(1, Math.floor(raw * 100) / 100);
  gameState.crashMultiplier = crash;
  gameState.crashPipeIndex = Math.max(1, Math.ceil((crash - 1) / MULTIPLIER_STEP));
}

function startRound() {
  const wager = Number(wagerInput.value);
  if (!Number.isFinite(wager) || wager <= 0) {
    setStatus('INVALID WAGER');
    return;
  }
  if (wager > gameState.balance) {
    setStatus('INSUFFICIENT BALANCE');
    return;
  }

  gameState.wager = Math.floor(wager * 100) / 100;
  gameState.balance -= gameState.wager;
  updateBalance();

  gameState.roundState = 'countdown';
  gameState.countdown = 1.4;
  gameState.multiplier = 1.0;
  gameState.pipesPassed = 0;
  gameState.pipes = [];
  gameState.lastSpawn = 0;
  gameState.nextPipeIndex = 1;
  gameState.bloodSplashStart = 0;
  resetBird();
  generateCrash();
  setStatus('GET READY');
  updateHUD();
  setButtons();
}

function endRound(reason) {
  gameState.roundState = reason;
  setButtons();
  if (reason === 'crashed' || reason === 'cashed') {
    setTimeout(() => {
      gameState.roundState = 'idle';
      setStatus('READY');
      setButtons();
      updateHUD();
    }, 1200);
  }
}

function cashOut() {
  if (gameState.roundState !== 'running') return;
  const payout = gameState.wager * gameState.multiplier;
  gameState.balance += payout;
  updateBalance();
  setStatus('CASHED OUT');
  endRound('cashed');
}

function spawnPipe() {
  const gapY = 90 + Math.random() * (GAME_HEIGHT - GROUND_HEIGHT - PIPE_GAP - 120);
  gameState.pipes.push({
    x: GAME_WIDTH + 20,
    gapY,
    gapCenter: gapY + PIPE_GAP / 2,
    passed: false,
    index: gameState.nextPipeIndex,
    crashTriggered: false,
    closing: false,
    closeStart: 0,
    closeDuration: 180
  });
  gameState.nextPipeIndex += 1;
}

function getPipeGap(pipe, now) {
  if (!pipe.closing) {
    return { top: pipe.gapY, bottom: pipe.gapY + PIPE_GAP };
  }

  const elapsed = now - pipe.closeStart;
  const progress = clamp(elapsed / pipe.closeDuration, 0, 1);
  const dynamicGap = PIPE_GAP * (1 - progress);
  const top = pipe.gapCenter - dynamicGap / 2;
  const bottom = pipe.gapCenter + dynamicGap / 2;
  return { top, bottom, progress };
}

function updatePipes(delta) {
  for (const pipe of gameState.pipes) {
    pipe.x -= PIPE_SPEED * delta;
  }
  gameState.pipes = gameState.pipes.filter(pipe => pipe.x > -PIPE_WIDTH - 20);
}

function updateBird(delta) {
  const bird = gameState.bird;
  bird.velocity += GRAVITY * delta;
  bird.y += bird.velocity * delta;
}

function detectCollision(pipe, now) {
  const bird = gameState.bird;
  const birdLeft = bird.x - bird.radius;
  const birdRight = bird.x + bird.radius;
  const birdTop = bird.y - bird.radius;
  const birdBottom = bird.y + bird.radius;

  const pipeLeft = pipe.x;
  const pipeRight = pipe.x + PIPE_WIDTH;
  const gap = getPipeGap(pipe, now);
  const gapTop = gap.top;
  const gapBottom = gap.bottom;

  if (birdRight > pipeLeft && birdLeft < pipeRight) {
    if (pipe.index === gameState.crashPipeIndex && !pipe.crashTriggered) {
      const birdCenterY = bird.y;
      const inGap = birdCenterY > gapTop && birdCenterY < gapBottom;
      if (inGap) {
        pipe.crashTriggered = true;
        pipe.closing = true;
        pipe.closeStart = now;
        setStatus('YOU GOT COOKED');
        gameState.roundState = 'crashing';
        setButtons();
      }
    }

    if (gameState.roundState === 'running' && (birdTop < gapTop || birdBottom > gapBottom)) {
      setStatus('YOU GOT COOKED');
      endRound('crashed');
      return true;
    }
  }
  return false;
}

function updateScore(pipe) {
  if (pipe.passed) return;
  if (pipe.x + PIPE_WIDTH < gameState.bird.x) {
    pipe.passed = true;
    gameState.pipesPassed += 1;
    gameState.multiplier = 1 + gameState.pipesPassed * MULTIPLIER_STEP;
    updateHUD();
  }
}

function updateGame(delta) {
  const now = performance.now();
  if (gameState.roundState === 'countdown') {
    gameState.countdown -= delta / 60;
    if (gameState.countdown <= 0) {
      gameState.roundState = 'running';
      setStatus('FLY');
      setButtons();
    }
  }

  if (gameState.roundState !== 'running' && gameState.roundState !== 'crashing') return;

  if (gameState.roundState === 'running') {
    gameState.lastSpawn += delta * (1000 / 60);
    if (gameState.lastSpawn >= PIPE_SPAWN_INTERVAL) {
      gameState.lastSpawn = 0;
      spawnPipe();
    }
  }

  updateBird(delta);
  updatePipes(delta);

  if (gameState.bird.y + gameState.bird.radius > GAME_HEIGHT - GROUND_HEIGHT) {
    setStatus('YOU GOT COOKED');
    endRound('crashed');
  }

  if (gameState.bird.y - gameState.bird.radius < 0) {
    setStatus('YOU GOT COOKED');
    endRound('crashed');
  }

  for (const pipe of gameState.pipes) {
    if (detectCollision(pipe, now)) return;
    if (gameState.roundState === 'running') {
      updateScore(pipe);
    }
    if (pipe.closing) {
      const gap = getPipeGap(pipe, now);
      const birdTop = gameState.bird.y - gameState.bird.radius;
      const birdBottom = gameState.bird.y + gameState.bird.radius;
      const gapClosed = gap.progress >= 1;
      const overlap = birdTop < gap.bottom && birdBottom > gap.top;
      if (overlap || gapClosed) {
        gameState.bloodSplashStart = now;
        setStatus('YOU GOT COOKED');
        endRound('crashed');
        return;
      }
    }
  }
}

function drawBackground() {
  ctx.fillStyle = '#050505';
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  ctx.strokeStyle = 'rgba(57, 255, 20, 0.08)';
  ctx.lineWidth = 1;
  for (let y = 40; y < GAME_HEIGHT - GROUND_HEIGHT; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(GAME_WIDTH, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#0c220c';
  ctx.fillRect(0, GAME_HEIGHT - GROUND_HEIGHT, GAME_WIDTH, GROUND_HEIGHT);
}

function drawPipes() {
  for (const pipe of gameState.pipes) {
    const gap = getPipeGap(pipe, performance.now());
    ctx.fillStyle = '#39ff14';
    ctx.fillRect(pipe.x, 0, PIPE_WIDTH, gap.top);
    ctx.fillRect(pipe.x, gap.bottom, PIPE_WIDTH, GAME_HEIGHT - GROUND_HEIGHT - gap.bottom);

    ctx.fillStyle = '#1a5c1a';
    ctx.fillRect(pipe.x - 2, gap.top - 10, PIPE_WIDTH + 4, 10);
    ctx.fillRect(pipe.x - 2, gap.bottom, PIPE_WIDTH + 4, 10);
  }
}

function drawBird() {
  const bird = gameState.bird;
  const size = 32;
  ctx.save();
  ctx.translate(bird.x, bird.y);
  ctx.rotate(Math.min(Math.max(bird.velocity / 10, -0.4), 0.4));

  if (birdReady) {
    ctx.drawImage(birdImg, -size / 2, -size / 2, size, size);
  } else {
    ctx.fillStyle = '#39ff14';
    ctx.beginPath();
    ctx.arc(0, 0, bird.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawBloodSplash(now) {
  if (!gameState.bloodSplashStart) return;
  const elapsed = now - gameState.bloodSplashStart;
  if (elapsed > gameState.bloodSplashDuration) return;
  const progress = clamp(elapsed / gameState.bloodSplashDuration, 0, 1);
  const alpha = 1 - progress;

  ctx.save();
  ctx.globalAlpha = 0.75 * alpha;
  ctx.fillStyle = '#ff003c';

  const centers = [
    { x: GAME_WIDTH * 0.48, y: GAME_HEIGHT * 0.45, r: 26 },
    { x: GAME_WIDTH * 0.55, y: GAME_HEIGHT * 0.48, r: 18 },
    { x: GAME_WIDTH * 0.42, y: GAME_HEIGHT * 0.5, r: 14 },
    { x: GAME_WIDTH * 0.58, y: GAME_HEIGHT * 0.4, r: 12 }
  ];

  for (const spot of centers) {
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, spot.r * (0.7 + progress * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function render() {
  ctx.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  drawBackground();
  drawPipes();
  drawBird();
  drawBloodSplash(performance.now());
}

function gameLoop(timestamp) {
  const deltaTime = gameState.lastTime ? (timestamp - gameState.lastTime) / (1000 / 60) : 1;
  gameState.lastTime = timestamp;

  updateGame(deltaTime);
  render();

  requestAnimationFrame(gameLoop);
}

function flap() {
  if (gameState.roundState !== 'running') return;
  gameState.bird.velocity = FLAP_STRENGTH;
}

betButton.addEventListener('click', startRound);
cashoutButton.addEventListener('click', cashOut);

window.addEventListener('keydown', (event) => {
  if (event.code === 'Space') {
    event.preventDefault();
    if (gameState.roundState === 'idle') {
      startRound();
      return;
    }
    flap();
  }
  if (event.code === 'Enter') {
    cashOut();
  }
});

window.addEventListener('pointerdown', (event) => {
  if (event.target.closest('.controls')) return;
  if (gameState.roundState === 'idle') {
    startRound();
    return;
  }
  flap();
});

window.addEventListener('resize', resizeCanvas);

resizeCanvas();
updateBalance();
updateHUD();
setButtons();
setStatus('READY');
requestAnimationFrame(gameLoop);
