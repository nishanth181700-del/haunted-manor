/* HAUNTED MANOR - THE FINAL NIGHTMARE
 * Core game architecture, rendering context setup, dynamic lighting, AI, and state loop.
 */
(function () {
  "use strict";

  const VIEW_W = 960;
  const VIEW_H = 540;
  const LEVELS = window.ManorData.LEVELS;
  let currentLevelIndex = 0;
  let currentLevel = LEVELS[0];
  let TOTAL_KEYS = currentLevel.cluesRequired;

  // --- DOM Elements ---
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas ? canvas.getContext("2d") : null;

  const ui = {
    contextError: document.getElementById("contextError"),
    titleOverlay: document.getElementById("titleOverlay"),
    pauseOverlay: document.getElementById("pauseOverlay"),
    gameOverOverlay: document.getElementById("gameOverOverlay"),
    victoryOverlay: document.getElementById("victoryOverlay"),
    levelCompleteOverlay: document.getElementById("levelCompleteOverlay"),
    nextLevelBtn: document.getElementById("nextLevelBtn"),
    levelCompleteStats: document.getElementById("levelCompleteStats"),
    startBtn: document.getElementById("startBtn"),
    resumeBtn: document.getElementById("resumeBtn"),
    restartFromPauseBtn: document.getElementById("restartFromPauseBtn"),
    retryBtn: document.getElementById("retryBtn"),
    playAgainBtn: document.getElementById("playAgainBtn"),
    pauseBtn: document.getElementById("pauseBtn"),
    audioToggleBtn: document.getElementById("audioToggleBtn"),
    audioIcon: document.getElementById("audioIcon"),
    statusReadout: document.getElementById("statusReadout"),
    gameOverStats: document.getElementById("gameOverStats"),
    victoryStats: document.getElementById("victoryStats"),
    touchLightBtn: document.getElementById("touchLightBtn"),
    touchInteractBtn: document.getElementById("touchInteractBtn"),
    touchSprintBtn: document.getElementById("touchSprintBtn"),
  };

  if (!canvas || !ctx) {
    if (ui.contextError) ui.contextError.hidden = false;
    if (ui.titleOverlay) ui.titleOverlay.hidden = true;
    if (ui.statusReadout) ui.statusReadout.textContent = "CANVAS CONTEXT ERROR";
    return;
  }

  // Ensure exact logical canvas dimensions (960 x 540)
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  ctx.imageSmoothingEnabled = true;

  // Offscreen lighting buffer matching 960 x 540
  const lightCanvas = document.createElement("canvas");
  lightCanvas.width = VIEW_W;
  lightCanvas.height = VIEW_H;
  const lightCtx = lightCanvas.getContext("2d");

  const audio = new window.HorrorAudio();

  // --- Game State ---
  const STATE = {
    TITLE: "title",
    PLAYING: "playing",
    PAUSED: "paused",
    GAMEOVER: "gameover",
    LEVEL_COMPLETE: "levelcomplete",
    VICTORY: "victory",
  };

  let gameState = STATE.TITLE;
  let manor = window.ManorData.createManorData(0);
  let lastTimestamp = 0;
  let elapsedTime = 0;
  let timeRemaining = currentLevel.timeLimit;
  let worldTime = 0;
  let keysCollected = 0;
  let score = 0;
  let maxBossHealth = 100;
  let bossHealth = 100;
  let damageTaken = 0;
  let investigateTarget = null;
  let investigateProgress = 0;
  const INVESTIGATE_DURATION = 2.0;
  let flashCooldown = 0;
  const FLASH_COOLDOWN_MAX = 2.5;
  let flashBurst = { active: false, x: 0, y: 0, r: 0, maxR: 155, life: 0 };
  let totalDamageTaken = 0;
  let shadeAwakened = false;

  // Effects
  let shakeMag = 0;
  let damageFlash = 0;
  let lightningAlpha = 0;
  let lightningTimer = 11 + Math.random() * 14;
  let pendingThunder = -1;
  let roomBanner = { text: "", timer: 0 };
  let toast = { text: "", color: "#e6dfd5", timer: 0 };
  let currentRoomName = "";
  let promptText = "";

  // Camera
  const camera = {
    x: 18 * 40 - VIEW_W / 2,
    y: 18 * 40 - VIEW_H / 2,
  };

  // Input state
  const keysDown = new Set();
  const touchState = { up: false, down: false, left: false, right: false, sprint: false };
  const mouse = { x: VIEW_W / 2, y: VIEW_H / 2 - 40, active: false };

  // Entities
  let player = null;
  let enemies = [];
  let dustMotes = [];
  let bloodRipples = [];
  let particles = [];
  let bossProjectiles = [];
  let bossShockwaves = [];
  let bossAttackTimer = 3.2;
  let bossNextAttackShock = false;

  function spawnParticles(x, y, count, colors, speedMin = 40, speedMax = 150, sizeMin = 2, sizeMax = 4.5, lifeMax = 0.7) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const life = lifeMax * (0.55 + Math.random() * 0.45);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        color: Array.isArray(colors) ? colors[i % colors.length] : colors,
        life,
        maxLife: life,
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }
  }

  function renderParticles() {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * a), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function initDustMotes() {
    dustMotes = [];
    for (let i = 0; i < 65; i++) {
      dustMotes.push({
        x: Math.random() * manor.width,
        y: Math.random() * manor.height,
        r: 0.9 + Math.random() * 1.9,
        vx: (Math.random() - 0.5) * 14,
        vy: (Math.random() - 0.5) * 10 - 3,
        alpha: 0.16 + Math.random() * 0.42,
      });
    }
  }

  const CHARACTERS = {
    investigator: {
      name: "INVESTIGATOR",
      speed: 122,
      sprintSpeed: 196,
      maxHealth: 100,
      maxStamina: 100,
      maxBattery: 100,
      coatColor: "#4d5563",
    },
    runner: {
      name: "RUNNER",
      speed: 138,
      sprintSpeed: 218,
      maxHealth: 85,
      maxStamina: 125,
      maxBattery: 90,
      coatColor: "#3b5952",
    },
    occultist: {
      name: "OCCULTIST",
      speed: 118,
      sprintSpeed: 188,
      maxHealth: 110,
      maxStamina: 95,
      maxBattery: 130,
      coatColor: "#543866",
    },
  };

  let selectedCharacterKey = "investigator";

  function initializeCharacter(characterKey = selectedCharacterKey) {
    selectedCharacterKey = CHARACTERS[characterKey] ? characterKey : "investigator";
    const profile = CHARACTERS[selectedCharacterKey];
    return {
      role: profile.name,
      coatColor: profile.coatColor,
      x: manor.playerSpawn.x,
      y: manor.playerSpawn.y,
      radius: 11,
      angle: -Math.PI / 2,
      speed: profile.speed,
      sprintSpeed: profile.sprintSpeed,
      health: profile.maxHealth,
      maxHealth: profile.maxHealth,
      hearts: 3,
      maxHearts: 3,
      stamina: profile.maxStamina,
      maxStamina: profile.maxStamina,
      exhausted: false,
      battery: profile.maxBattery,
      maxBattery: profile.maxBattery,
      flashlightOn: true,
      flickerFactor: 1,
      hiding: false,
      hidingSpot: null,
      invulnTimer: 0,
      stepTimer: 0,
      bobPhase: 0,
      moving: false,
      sprinting: false,
      noiseLevel: 0,
    };
  }

  function createPlayer() {
    return initializeCharacter(selectedCharacterKey);
  }

  const GHOST_STYLES = {
    wraith: {
      cloak: "#16080f",
      auraCalm: "rgba(182, 36, 56, 0.34)",
      eyeCalm: "#ff5c6c",
      trail: "rgba(38, 10, 20, ",
      speedMult: 1.0,
      hoverAmp: 4.0,
      hoverFreq: 3.2,
    },
    shade: {
      cloak: "#0b1424",
      auraCalm: "rgba(86, 152, 232, 0.36)",
      eyeCalm: "#8ce0ff",
      trail: "rgba(22, 42, 74, ",
      speedMult: 0.92,
      hoverAmp: 5.0,
      hoverFreq: 2.8,
    },
    banshee: {
      cloak: "#1b0d2c",
      auraCalm: "rgba(176, 92, 240, 0.40)",
      eyeCalm: "#e39eff",
      trail: "rgba(56, 22, 88, ",
      speedMult: 1.08,
      hoverAmp: 6.2,
      hoverFreq: 4.1,
    },
    phantom: {
      cloak: "#0b1f18",
      auraCalm: "rgba(82, 210, 148, 0.36)",
      eyeCalm: "#9effcf",
      trail: "rgba(18, 56, 42, ",
      speedMult: 0.96,
      hoverAmp: 4.6,
      hoverFreq: 3.6,
    },
  };

  function createEnemy(spawn, isShade) {
    const startWaypoint = Math.floor(Math.random() * manor.patrol.length);
    const spd = currentLevel.ghostSpeed;
    const styleKey = spawn.style || (isShade ? "shade" : "wraith");
    const style = GHOST_STYLES[styleKey] || GHOST_STYLES.wraith;
    return {
      x: spawn.x,
      y: spawn.y,
      radius: 13,
      angle: Math.PI / 2,
      styleKey,
      style,
      isShade: Boolean(isShade),
      active: isShade ? Boolean(currentLevel.shadeStartsActive) : true,
      state: "patrol", // patrol | investigate | chase | search
      patrolIdx: startWaypoint,
      targetX: manor.patrol[startWaypoint].x,
      targetY: manor.patrol[startWaypoint].y,
      lastSeenX: spawn.x,
      lastSeenY: spawn.y,
      searchTimer: 0,
      stateCooldown: 0,
      stunTimer: 0,
      hoverPhase: Math.random() * Math.PI * 2,
      speedPatrol: Math.round(spd.patrol * style.speedMult),
      speedInvestigate: Math.round(spd.investigate * style.speedMult),
      speedChase: Math.round(spd.chase * style.speedMult),
      trail: [],
      stuckTimer: 0,
      prevX: spawn.x,
      prevY: spawn.y,
      avoidAngle: 0,
    };
  }

  function resetGame(targetState = STATE.PLAYING, levelIdx = 0) {
    currentLevelIndex = Math.max(0, Math.min(LEVELS.length - 1, levelIdx));
    currentLevel = LEVELS[currentLevelIndex];
    TOTAL_KEYS = currentLevel.cluesRequired;

    manor = window.ManorData.createManorData(currentLevelIndex);
    player = createPlayer();
    const spawnList = manor.wraithSpawns.slice(0, currentLevel.ghostCount || 2);
    enemies = spawnList.map((s) => createEnemy(s, s.isShade));

    // Spawn THE DARK LORD boss in Level 4
    if (currentLevelIndex === 3) {
      enemies.push({
        x: 18 * manor.tileSize,
        y: 6 * manor.tileSize,
        radius: 26,
        angle: Math.PI / 2,
        styleKey: "darklord",
        style: GHOST_STYLES.wraith,
        isBoss: true,
        isShade: false,
        active: true,
        state: "patrol",
        patrolIdx: 0,
        targetX: manor.patrol[0].x,
        targetY: manor.patrol[0].y,
        lastSeenX: 18 * manor.tileSize,
        lastSeenY: 6 * manor.tileSize,
        searchTimer: 0,
        stateCooldown: 0,
        stunTimer: 0,
        hoverPhase: 0,
        speedPatrol: 66,
        speedInvestigate: 92,
        speedChase: 126,
        trail: [],
        stuckTimer: 0,
        prevX: 18 * manor.tileSize,
        prevY: 6 * manor.tileSize,
        avoidAngle: 0,
      });
    }
    bloodRipples = [];
    particles = [];
    bossProjectiles = [];
    bossShockwaves = [];
    bossAttackTimer = 3.2;
    bossNextAttackShock = false;
    initDustMotes();

    if (levelIdx === 0) {
      elapsedTime = 0;
      totalDamageTaken = 0;
      score = 0;
    }
    timeRemaining = currentLevel.timeLimit;
    keysCollected = 0;
    investigateTarget = null;
    investigateProgress = 0;
    flashCooldown = 0;
    flashBurst.active = false;
    maxBossHealth = currentLevelIndex === 3 ? 4 : 100 + currentLevelIndex * 25;
    bossHealth = maxBossHealth;
    damageTaken = 0;
    shadeAwakened = Boolean(currentLevel.shadeStartsActive);
    shakeMag = 0;
    damageFlash = 0;
    lightningAlpha = 0;
    lightningTimer = 10 + Math.random() * 14;
    pendingThunder = -1;
    currentRoomName = "";
    roomBanner = { text: "", timer: 0 };
    toast = {
      text: `LEVEL ${currentLevel.number}: ${currentLevel.name} — FIND ${TOTAL_KEYS} CLUES`,
      color: currentLevel.theme.accent,
      timer: 4.5,
    };

    camera.x = player.x - VIEW_W / 2;
    camera.y = player.y - VIEW_H / 2;
    clampCamera();

    setState(targetState);
    if (targetState === STATE.PLAYING) {
      updateRoomDiscovery();
      showRoomBanner(`LEVEL ${currentLevel.number}: ${currentLevel.name}`);
      revealFogAround(player.x, player.y, 4);
    }
  }

  function setState(next) {
    gameState = next;
    ui.titleOverlay.hidden = next !== STATE.TITLE;
    ui.pauseOverlay.hidden = next !== STATE.PAUSED;
    ui.gameOverOverlay.hidden = next !== STATE.GAMEOVER;
    if (ui.levelCompleteOverlay) ui.levelCompleteOverlay.hidden = next !== STATE.LEVEL_COMPLETE;
    ui.victoryOverlay.hidden = next !== STATE.VICTORY;
    ui.pauseBtn.hidden = !(next === STATE.PLAYING || next === STATE.PAUSED);

    const statusLabels = {
      [STATE.TITLE]: "READY — TITLE SCREEN",
      [STATE.PLAYING]: "SURVIVING...",
      [STATE.PAUSED]: "PAUSED",
      [STATE.LEVEL_COMPLETE]: "LEVEL COMPLETE",
      [STATE.GAMEOVER]: "LOST IN DARKNESS",
      [STATE.VICTORY]: "ESCAPED ALIVE",
    };
    ui.statusReadout.textContent = statusLabels[next] || "READY";
  }

  function showToast(text, color = "#e6dfd5", duration = 2.8) {
    toast.text = text;
    toast.color = color;
    toast.timer = duration;
  }

  function showRoomBanner(name) {
    roomBanner.text = name;
    roomBanner.timer = 2.6;
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  // --- Collision & Geometry Helpers ---
  function isSolidTile(col, row) {
    if (col < 0 || row < 0 || col >= manor.cols || row >= manor.rows) return true;
    const ch = manor.tiles[row][col];
    if (ch === "#" || ch === "T" || ch === "O") return true;
    if (ch === "G" && keysCollected < TOTAL_KEYS) return true;
    return false;
  }

  function isOpaqueTile(col, row) {
    if (col < 0 || row < 0 || col >= manor.cols || row >= manor.rows) return true;
    const ch = manor.tiles[row][col];
    return ch === "#" || ch === "G";
  }

  function resolveCircleWorldCollision(entity) {
    const T = manor.tileSize;
    const r = entity.radius;
    const minC = Math.floor((entity.x - r) / T) - 1;
    const maxC = Math.floor((entity.x + r) / T) + 1;
    const minR = Math.floor((entity.y - r) / T) - 1;
    const maxR = Math.floor((entity.y + r) / T) + 1;

    for (let row = minR; row <= maxR; row++) {
      for (let col = minC; col <= maxC; col++) {
        if (!isSolidTile(col, row)) continue;
        const rx = col * T;
        const ry = row * T;
        const closestX = Math.max(rx, Math.min(entity.x, rx + T));
        const closestY = Math.max(ry, Math.min(entity.y, ry + T));
        const dx = entity.x - closestX;
        const dy = entity.y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < r * r) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const overlap = r - dist;
            entity.x += (dx / dist) * overlap;
            entity.y += (dy / dist) * overlap;
          } else {
            // Center inside tile — push out along shallowest axis
            const cx = rx + T / 2;
            const cy = ry + T / 2;
            const ox = entity.x - cx;
            const oy = entity.y - cy;
            if (Math.abs(ox) > Math.abs(oy)) {
              entity.x += ox >= 0 ? T / 2 + r : -(T / 2 + r);
            } else {
              entity.y += oy >= 0 ? T / 2 + r : -(T / 2 + r);
            }
          }
        }
      }
    }

    entity.x = Math.max(T + r, Math.min(manor.width - T - r, entity.x));
    entity.y = Math.max(T + r, Math.min(manor.height - r, entity.y));
  }

  function hasLineOfSight(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    const steps = Math.ceil(dist / 16);
    if (steps <= 1) return true;
    const T = manor.tileSize;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = x1 + dx * t;
      const sy = y1 + dy * t;
      if (isOpaqueTile(Math.floor(sx / T), Math.floor(sy / T))) {
        return false;
      }
    }
    return true;
  }

  function revealFogAround(wx, wy, radiusTiles) {
    const T = manor.tileSize;
    const pc = Math.floor(wx / T);
    const pr = Math.floor(wy / T);
    const r2 = radiusTiles * radiusTiles;
    for (let r = pr - radiusTiles; r <= pr + radiusTiles; r++) {
      if (r < 0 || r >= manor.rows) continue;
      for (let c = pc - radiusTiles; c <= pc + radiusTiles; c++) {
        if (c < 0 || c >= manor.cols) continue;
        if ((c - pc) * (c - pc) + (r - pr) * (r - pr) <= r2) {
          manor.explored[r][c] = 1;
        }
      }
    }
  }

  function clampCamera() {
    camera.x = Math.max(0, Math.min(manor.width - VIEW_W, camera.x));
    camera.y = Math.max(0, Math.min(manor.height - VIEW_H, camera.y));
  }

  function angleDiff(a, b) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  // --- Player Actions ---
  function triggerFlashAttack() {
    if (gameState !== STATE.PLAYING || player.hiding) return;
    if (flashCooldown > 0) {
      showToast(`FLASH RECHARGING (${flashCooldown.toFixed(1)}s)`, "#d9a056", 1.1);
      return;
    }
    if (player.battery < 8) {
      audio.playFlashlightClick(false);
      showToast("BATTERY TOO LOW FOR FLASH ATTACK", "#df3a4b", 1.6);
      return;
    }

    player.battery = Math.max(0, player.battery - 8);
    flashCooldown = FLASH_COOLDOWN_MAX;
    flashBurst = { active: true, x: player.x, y: player.y, r: 16, maxR: 160, life: 0.45 };
    shakeMag = Math.max(shakeMag, 4.5);
    audio.playFlashlightClick(true);

    let stunnedCount = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active) continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d <= (e.isBoss ? 185 : 165)) {
        e.stunTimer = e.isBoss ? 2.6 : 2.8;
        stunnedCount++;
        score += e.isBoss ? 200 : 50;
        spawnParticles(
          e.x,
          e.y,
          e.isBoss ? 26 : 14,
          e.isBoss ? ["#ff6b8a", "#e08aff", "#ffe680"] : ["#fff5b8", "#9be8ff", "#d4a8ff"],
          55,
          185,
          2,
          5,
          0.75
        );
        if (e.isBoss) {
          bossHealth = Math.max(0, bossHealth - 1);
          if (bossHealth <= 0) {
            e.active = false;
            score += 1500;
            spawnParticles(e.x, e.y, 40, ["#ff4d6d", "#e38aff", "#ffe896"], 70, 230, 3, 6.5, 1.0);
            showToast("THE DARK LORD DEFEATED! +1500 PTS", "#ffe896", 3.2);
          } else {
            showToast(`DARK LORD HIT! ${bossHealth}/${maxBossHealth} HP LEFT`, "#ff6b8a", 2.0);
          }
        }
        if (d > 0.1) {
          e.x += (dx / d) * 26;
          e.y += (dy / d) * 26;
          resolveCircleWorldCollision(e);
        }
      }
    }

    if (stunnedCount > 0) {
      showToast(`FLASH STUNNED ${stunnedCount} GHOST(S)! +${stunnedCount * 50}`, "#fff0a8", 1.8);
    }
  }

  function toggleFlashlight() {
    if (gameState !== STATE.PLAYING || player.hiding) return;
    if (!player.flashlightOn && player.battery <= 0.5) {
      audio.playFlashlightClick(false);
      showToast("BATTERY DEPLETED — FIND A SPARE BATTERY", "#d9a056", 2.0);
      return;
    }
    player.flashlightOn = !player.flashlightOn;
    audio.playFlashlightClick(player.flashlightOn);
  }

  function findNearbyWardrobe() {
    let best = null;
    let bestDist = 48;
    for (let i = 0; i < manor.wardrobes.length; i++) {
      const w = manor.wardrobes[i];
      const d = Math.hypot(player.x - w.x, player.y - w.y);
      if (d < bestDist) {
        bestDist = d;
        best = w;
      }
    }
    return best;
  }

  function tryInteract() {
    if (gameState !== STATE.PLAYING) return;

    if (player.hiding) {
      player.hiding = false;
      player.hidingSpot = null;
      audio.playHide(false);
      showToast("STEPPED OUT OF COVER", "#c8bfb5", 1.5);
      return;
    }

    // Check exit gate
    const gate = manor.exitZone;
    if (Math.hypot(player.x - gate.centerX, player.y - gate.centerY) < 62) {
      if (keysCollected >= TOTAL_KEYS) {
        triggerVictory();
      } else {
        audio.playLocked();
        showToast(`GATE LOCKED — ${TOTAL_KEYS - keysCollected} KEY(S) REMAINING`, "#df3a4b", 2.5);
      }
      return;
    }

    // Check wardrobe hiding
    const spot = findNearbyWardrobe();
    if (spot) {
      player.hiding = true;
      player.hidingSpot = spot;
      player.flashlightOn = false;
      player.moving = false;
      player.sprinting = false;
      audio.playHide(true);
      showToast(`HIDING IN ${spot.label} — [E] TO EXIT`, "#9ab8a8", 2.2);
    }
  }

  function triggerGameOver(reason = "") {
    audio.playDamage();
    setState(STATE.GAMEOVER);
    const prefix = reason ? `${reason}   •   ` : "";
    ui.gameOverStats.textContent = `${prefix}LEVEL ${currentLevel.number}/4 (${currentLevel.name})   •   CLUES: ${keysCollected}/${TOTAL_KEYS}   •   TIME: ${formatTime(elapsedTime)}`;
  }

  function triggerVictory() {
    score += 500;
    totalDamageTaken += damageTaken;
    audio.playVictory();
    if (currentLevelIndex < LEVELS.length - 1) {
      setState(STATE.LEVEL_COMPLETE);
      if (ui.levelCompleteStats) {
        ui.levelCompleteStats.textContent = `COMPLETED: ${currentLevel.name}   •   CURRENT SCORE: ${score}`;
      }
      return;
    }
    setState(STATE.VICTORY);
    ui.victoryStats.textContent = `ALL 4 LEVELS CLEARED   •   FINAL SCORE: ${score}   •   TIME: ${formatTime(elapsedTime)}`;
  }

  // --- Update Loop ---
  function update(dt) {
    worldTime += dt;
    updateDust(dt);
    updateLightning(dt);

    if (gameState === STATE.TITLE) {
      // Gentle living manor pan behind the title card
      camera.x = manor.width / 2 - VIEW_W / 2 + Math.sin(worldTime * 0.22) * 180;
      camera.y = manor.height / 2 - VIEW_H / 2 + Math.cos(worldTime * 0.17) * 140;
      clampCamera();
      // Move Wraith gracefully through the background halls
      if (enemies[0]) {
        enemies[0].hoverPhase += dt * 2.1;
        enemies[0].x = manor.width / 2 + Math.sin(worldTime * 0.35) * 260;
        enemies[0].y = manor.height / 2 + Math.cos(worldTime * 0.24) * 160;
      }
      return;
    }

    if (gameState !== STATE.PLAYING) return;

    elapsedTime += dt;
    if (flashCooldown > 0) flashCooldown = Math.max(0, flashCooldown - dt);
    if (flashBurst.active) {
      flashBurst.life -= dt;
      flashBurst.r += dt * 360;
      if (flashBurst.life <= 0) flashBurst.active = false;
    }
    timeRemaining = Math.max(0, timeRemaining - dt);
    if (timeRemaining <= 0) {
      triggerGameOver("TIME EXPIRED");
      return;
    }
    shakeMag = Math.max(0, shakeMag - dt * 18);
    damageFlash = Math.max(0, damageFlash - dt * 1.9);
    if (roomBanner.timer > 0) roomBanner.timer -= dt;
    if (toast.timer > 0) toast.timer -= dt;

    updateBloodRipples(dt);
    updateParticles(dt);
    updateBossAttacks(dt);
    updatePlayer(dt);
    updateMovingObstacles(dt);
    updatePickups(dt);
    const closestThreat = updateEnemies(dt);
    audio.updateTension(dt, closestThreat);

    // Smooth camera with subtle mouse look-ahead
    const lookX = mouse.active && !player.hiding ? (mouse.x - VIEW_W / 2) * 0.14 : 0;
    const lookY = mouse.active && !player.hiding ? (mouse.y - VIEW_H / 2) * 0.14 : 0;
    const targetCamX = player.x - VIEW_W / 2 + lookX;
    const targetCamY = player.y - VIEW_H / 2 + lookY;
    camera.x += (targetCamX - camera.x) * Math.min(1, dt * 6.5);
    camera.y += (targetCamY - camera.y) * Math.min(1, dt * 6.5);
    clampCamera();

    updateRoomDiscovery();
    updateContextualPrompt();

    // Auto-escape when reaching the unlocked top exit door
    if (keysCollected >= TOTAL_KEYS && player.y <= manor.tileSize + 24 && Math.abs(player.x - manor.exitZone.centerX) < 42) {
      triggerVictory();
    }
  }

  function updateDust(dt) {
    for (let i = 0; i < dustMotes.length; i++) {
      const m = dustMotes[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < 0) m.x += manor.width;
      if (m.x > manor.width) m.x -= manor.width;
      if (m.y < 0) m.y += manor.height;
      if (m.y > manor.height) m.y -= manor.height;
    }
  }

  function updateLightning(dt) {
    if (lightningAlpha > 0) {
      lightningAlpha = Math.max(0, lightningAlpha - dt * 1.45);
    }
    if (pendingThunder > 0) {
      pendingThunder -= dt;
      if (pendingThunder <= 0) {
        audio.playThunder();
        shakeMag = Math.max(shakeMag, 2.2);
      }
    }
    lightningTimer -= dt;
    if (lightningTimer <= 0) {
      lightningAlpha = 0.24 + Math.random() * 0.16;
      pendingThunder = 0.45 + Math.random() * 0.9;
      lightningTimer = 18 + Math.random() * 22;
    }
  }

  function updateBloodRipples(dt) {
    for (let i = bloodRipples.length - 1; i >= 0; i--) {
      bloodRipples[i].life -= dt;
      bloodRipples[i].r += dt * 42;
      if (bloodRipples[i].life <= 0) bloodRipples.splice(i, 1);
    }
  }

  function updatePlayer(dt) {
    if (player.invulnTimer > 0) player.invulnTimer -= dt;

    if (player.hiding) {
      player.noiseLevel = 0;
      player.stamina = Math.min(player.maxStamina, player.stamina + dt * 22);
      return;
    }

    let ix = 0;
    let iy = 0;
    if (keysDown.has("KeyW") || keysDown.has("ArrowUp") || touchState.up) iy -= 1;
    if (keysDown.has("KeyS") || keysDown.has("ArrowDown") || touchState.down) iy += 1;
    if (keysDown.has("KeyA") || keysDown.has("ArrowLeft") || touchState.left) ix -= 1;
    if (keysDown.has("KeyD") || keysDown.has("ArrowRight") || touchState.right) ix += 1;

    const moving = ix !== 0 || iy !== 0;
    player.moving = moving;

    const wantsSprint =
      moving &&
      (keysDown.has("ShiftLeft") || keysDown.has("ShiftRight") || touchState.sprint) &&
      !player.exhausted &&
      player.stamina > 2;

    player.sprinting = wantsSprint;

    if (wantsSprint) {
      player.stamina = Math.max(0, player.stamina - dt * 24);
      if (player.stamina <= 0.5) player.exhausted = true;
    } else {
      player.stamina = Math.min(player.maxStamina, player.stamina + dt * (moving ? 10 : 19));
      if (player.exhausted && player.stamina >= 28) player.exhausted = false;
    }

    if (moving) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;
      const spd = wantsSprint ? player.sprintSpeed : player.speed;
      player.x += ix * spd * dt;
      player.y += iy * spd * dt;
      resolveCircleWorldCollision(player);
      player.bobPhase += dt * (wantsSprint ? 15 : 9);
      player.noiseLevel = wantsSprint ? 1.0 : 0.32;

      player.stepTimer -= dt;
      if (player.stepTimer <= 0) {
        audio.playFootstep(wantsSprint);
        player.stepTimer = wantsSprint ? 0.25 : 0.42;
      }

      if (!mouse.active) {
        const targetAngle = Math.atan2(iy, ix);
        player.angle += angleDiff(player.angle, targetAngle) * Math.min(1, dt * 11);
      }
    } else {
      player.noiseLevel = 0;
      player.stepTimer = 0.08;
    }

    // Mouse aiming
    if (mouse.active) {
      const worldMX = mouse.x + camera.x;
      const worldMY = mouse.y + camera.y;
      const targetAngle = Math.atan2(worldMY - player.y, worldMX - player.x);
      player.angle += angleDiff(player.angle, targetAngle) * Math.min(1, dt * 18);
    }

    // Battery drain & low-battery flicker
    if (player.flashlightOn) {
      player.battery = Math.max(0, player.battery - dt * 1.45);
      if (player.battery <= 0) {
        player.flashlightOn = false;
        audio.playFlashlightClick(false);
        showToast("FLASHLIGHT DIED!", "#df3a4b", 2.2);
      } else if (player.battery < 26) {
        const n = Math.sin(worldTime * 31) * Math.sin(worldTime * 13.7);
        player.flickerFactor = n > 0.65 ? 0.22 : 0.72 + 0.28 * Math.random();
      } else {
        player.flickerFactor = 0.96 + 0.04 * Math.sin(worldTime * 7.5);
      }
    } else {
      player.flickerFactor = 0;
    }

    revealFogAround(player.x, player.y, player.flashlightOn ? 5 : 3);
  }

  function findNearbyClue() {
    let best = null;
    let bestDist = 48;
    for (let i = 0; i < manor.keys.length; i++) {
      const k = manor.keys[i];
      if (k.collected) continue;
      const d = Math.hypot(player.x - k.x, player.y - k.y);
      if (d < bestDist) {
        bestDist = d;
        best = k;
      }
    }
    return best;
  }

  function updatePickups(dt) {
    // 2-second Hold-to-Investigate system for mystery clues (E / Enter / Space)
    const holdingInvestigate =
      keysDown.has("KeyE") || keysDown.has("Enter") || keysDown.has("Space");
    const nearbyClue = !player.hiding ? findNearbyClue() : null;

    if (nearbyClue && holdingInvestigate) {
      if (investigateTarget !== nearbyClue) {
        investigateTarget = nearbyClue;
        investigateProgress = 0;
      }
      investigateProgress += dt;
      if (investigateProgress >= INVESTIGATE_DURATION) {
        nearbyClue.collected = true;
        investigateTarget = null;
        investigateProgress = 0;
        keysCollected++;
        score += 300;
        bossHealth = Math.max(0, Math.round(maxBossHealth * (1 - keysCollected / TOTAL_KEYS)));
        spawnParticles(nearbyClue.x, nearbyClue.y, 22, ["#ffe680", "#fff7cc", "#f2a93b"], 50, 175, 2.2, 5, 0.85);
        audio.playPickup("key");
        if (keysCollected >= TOTAL_KEYS) {
          showToast("ALL CLUES FOUND (+300)! ESCAPE THROUGH THE FRONT GATE!", "#6da384", 4.5);
        } else {
          showToast(`CLUE DISCOVERED +300 PTS (${keysCollected} / ${TOTAL_KEYS})`, "#e8c26b", 2.8);
        }

        // Escalate horror when 2nd clue is discovered
        if (keysCollected === 2 && !shadeAwakened && enemies[1]) {
          shadeAwakened = true;
          enemies[1].active = true;
          audio.playChaseSting();
          shakeMag = Math.max(shakeMag, 4.5);
          showToast("A SECOND PRESENCE AWAKENS IN THE MANOR...", "#df3a4b", 3.6);
        }
      }
    } else {
      investigateTarget = null;
      investigateProgress = 0;
    }

    for (let i = 0; i < manor.batteries.length; i++) {
      const b = manor.batteries[i];
      if (!b.collected && player.battery < 99 && Math.hypot(player.x - b.x, player.y - b.y) < 26) {
        b.collected = true;
        player.battery = Math.min(player.maxBattery, player.battery + 48);
        audio.playPickup("battery");
        showToast("+BATTERY CHARGE", "#8cd1f0", 1.9);
      }
    }

    for (let i = 0; i < manor.medkits.length; i++) {
      const m = manor.medkits[i];
      if (!m.collected && player.health < 99 && Math.hypot(player.x - m.x, player.y - m.y) < 26) {
        m.collected = true;
        player.health = Math.min(player.maxHealth, player.health + 38);
        audio.playPickup("medkit");
        showToast("+HEALTH RESTORED", "#7fd1a0", 1.9);
      }
    }
  }

  function updateEnemies(dt) {
    let highestThreat = 0;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active) continue;

      const hFreq = (e.style && e.style.hoverFreq) || 3.2;
      e.hoverPhase += dt * (e.state === "chase" ? hFreq * 1.9 : hFreq);
      if (e.stateCooldown > 0) e.stateCooldown -= dt;

      // Temporary stunned state — pauses movement and shivers
      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        e.x += (Math.random() - 0.5) * 1.1;
        continue;
      }

      // Record shadowy trail
      e.trail.push({ x: e.x, y: e.y, a: 0.45 });
      if (e.trail.length > 10) e.trail.shift();
      for (let t = 0; t < e.trail.length; t++) e.trail[t].a *= 0.88;

      const dx = player.x - e.x;
      const dy = player.y - e.y;
      const dist = Math.hypot(dx, dy);

      // Threat meter drives heartbeat & screen distortion
      const threatRadius = e.state === "chase" ? 390 : 280;
      const localThreat = Math.max(0, 1 - dist / threatRadius);
      if (localThreat > highestThreat) highestThreat = localThreat;

      // Detection logic
      const sightRange = player.hiding
        ? 0
        : player.flashlightOn
          ? 275
          : 138;
      const hearsPlayer =
        !player.hiding &&
        player.noiseLevel > 0.8 &&
        dist < 260;

      const canSee =
        !player.hiding &&
        dist < sightRange &&
        hasLineOfSight(e.x, e.y, player.x, player.y);

      if (canSee) {
        if (e.state !== "chase" && e.stateCooldown <= 0) {
          audio.playChaseSting();
          shakeMag = Math.max(shakeMag, 3.8);
          e.stateCooldown = 5;
        }
        e.state = "chase";
        e.lastSeenX = player.x;
        e.lastSeenY = player.y;
        e.targetX = player.x;
        e.targetY = player.y;
        e.searchTimer = 4.2;
      } else if (hearsPlayer && e.state !== "chase") {
        e.state = "investigate";
        e.targetX = player.x;
        e.targetY = player.y;
        e.searchTimer = 3.2;
      } else if (e.state === "chase") {
        e.targetX = e.lastSeenX;
        e.targetY = e.lastSeenY;
        if (Math.hypot(e.targetX - e.x, e.targetY - e.y) < 28 || player.hiding) {
          e.state = "search";
          e.searchTimer = 3.4;
        }
      } else if (e.state === "investigate") {
        if (Math.hypot(e.targetX - e.x, e.targetY - e.y) < 28) {
          e.state = "search";
          e.searchTimer = 2.6;
        }
      } else if (e.state === "search") {
        e.searchTimer -= dt;
        e.angle += Math.sin(worldTime * 3.1 + i) * dt * 2.2;
        if (e.searchTimer <= 0) {
          e.state = "patrol";
          e.patrolIdx = (e.patrolIdx + 1) % manor.patrol.length;
          e.targetX = manor.patrol[e.patrolIdx].x;
          e.targetY = manor.patrol[e.patrolIdx].y;
        }
      } else {
        // Patrol
        const wp = manor.patrol[e.patrolIdx];
        e.targetX = wp.x;
        e.targetY = wp.y;
        if (Math.hypot(wp.x - e.x, wp.y - e.y) < 30) {
          e.patrolIdx = (e.patrolIdx + 1 + Math.floor(Math.random() * 2)) % manor.patrol.length;
        }
      }

      // Movement with simple obstacle avoidance steering
      if (e.state !== "search") {
        const speed =
          e.state === "chase"
            ? e.speedChase
            : e.state === "investigate"
              ? e.speedInvestigate
              : e.speedPatrol;

        let desiredAngle = Math.atan2(e.targetY - e.y, e.targetX - e.x);

        // Stuck detection to steer smoothly around walls/tables
        const movedDist = Math.hypot(e.x - e.prevX, e.y - e.prevY);
        if (movedDist < speed * dt * 0.25) {
          e.stuckTimer += dt;
          if (e.stuckTimer > 0.25) {
            if (e.avoidAngle === 0) {
              e.avoidAngle = Math.random() < 0.5 ? Math.PI * 0.52 : -Math.PI * 0.52;
            }
            desiredAngle += e.avoidAngle;
          }
          if (e.stuckTimer > 1.8 && e.state === "patrol") {
            e.patrolIdx = (e.patrolIdx + 1) % manor.patrol.length;
            e.stuckTimer = 0;
            e.avoidAngle = 0;
          }
        } else {
          e.stuckTimer = Math.max(0, e.stuckTimer - dt * 1.5);
          if (e.stuckTimer <= 0.05) e.avoidAngle = 0;
        }

        e.prevX = e.x;
        e.prevY = e.y;

        e.angle += angleDiff(e.angle, desiredAngle) * Math.min(1, dt * 6.5);
        e.x += Math.cos(desiredAngle) * speed * dt;
        e.y += Math.sin(desiredAngle) * speed * dt;
        resolveCircleWorldCollision(e);
      }

      // Attack / Contact Damage (3-Heart Health System)
      if (!player.hiding && player.invulnTimer <= 0 && dist < player.radius + e.radius + 4) {
        player.hearts = Math.max(0, player.hearts - 1);
        player.health = Math.round((player.hearts / player.maxHearts) * player.maxHealth);
        damageTaken += 1;
        player.invulnTimer = 2.0;
        e.stunTimer = 2.4; // Temporary stun on hit
        damageFlash = 0.92;
        shakeMag = 11;
        bloodRipples.push({ x: player.x, y: player.y, r: 8, life: 0.75 });
        spawnParticles(player.x, player.y, 18, ["#ff3b5c", "#ff8095", "#c846ff"], 60, 185, 2, 4.8, 0.75);

        if (player.hearts <= 0) {
          triggerGameOver("ALL 3 HEARTS LOST");
          return 1;
        } else {
          // Reset player to safe starting position at the Grand Foyer
          player.x = manor.playerSpawn.x;
          player.y = manor.playerSpawn.y;
          player.flashlightOn = true;
          resolveCircleWorldCollision(player);
          audio.playDamage();
          showToast(`HIT! ${player.hearts} / ${player.maxHearts} HEARTS REMAINING`, "#ff4d63", 2.4);
        }
      }
    }

    return Math.min(1, highestThreat);
  }

  function updateRoomDiscovery() {
    const rm = window.ManorData.getRoomAt(player.x, player.y);
    if (rm.name !== currentRoomName) {
      currentRoomName = rm.name;
      if (rm.name !== "CORRIDOR") {
        showRoomBanner(rm.name);
      }
    }
  }

  function updateContextualPrompt() {
    promptText = "";
    if (player.hiding) {
      promptText = "[E] STEP OUT OF COVER";
      return;
    }
    const clue = findNearbyClue();
    if (clue) {
      if (investigateTarget === clue && investigateProgress > 0) {
        const pct = Math.min(100, Math.round((investigateProgress / INVESTIGATE_DURATION) * 100));
        promptText = `INVESTIGATING CLUE... ${pct}%`;
      } else {
        promptText = "HOLD [E] / [ENTER] / [SPACE] TO INVESTIGATE (2s)";
      }
      return;
    }
    const gate = manor.exitZone;
    if (Math.hypot(player.x - gate.centerX, player.y - gate.centerY) < 64) {
      promptText =
        keysCollected >= TOTAL_KEYS
          ? "[E] OPEN FRONT GATE — ESCAPE!"
          : `FRONT GATE LOCKED (${keysCollected} / ${TOTAL_KEYS} KEYS)`;
      return;
    }
    const spot = findNearbyWardrobe();
    if (spot) {
      promptText = `[E] HIDE IN ${spot.label}`;
    }
  }

  // --- Rendering ---
  function render() {
    ctx.save();
    ctx.fillStyle = "#040407";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // Apply micro screen shake
    const sx = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag * 2 : 0;
    const sy = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag * 2 : 0;

    ctx.save();
    ctx.translate(-Math.floor(camera.x) + sx, -Math.floor(camera.y) + sy);

    renderManorFloors();
    renderRoomOverlaysAndWindows();
    renderDecals();
    renderWardrobes();
    renderPickups();
    renderCandelabras();
    renderPlayer();
    renderEnemies();
    if (flashBurst.active) {
      ctx.save();
      const a = Math.max(0, flashBurst.life / 0.45);
      const grad = ctx.createRadialGradient(
        flashBurst.x, flashBurst.y, 4,
        flashBurst.x, flashBurst.y, flashBurst.r
      );
      grad.addColorStop(0, `rgba(255, 248, 200, ${0.58 * a})`);
      grad.addColorStop(0.55, `rgba(255, 224, 130, ${0.28 * a})`);
      grad.addColorStop(1, "rgba(255, 224, 130, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(flashBurst.x, flashBurst.y, flashBurst.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 244, 180, ${0.9 * a})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(flashBurst.x, flashBurst.y, flashBurst.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    renderBloodRipples();
    renderBossAttacks();
    renderParticles();
    renderMovingObstacles();
    renderManorWalls();
    renderDustMotes();

    ctx.restore();

    // Dynamic lighting / darkness pass
    renderLightingOverlay();

    // Atmospheric horror post-processing
    renderAtmosphereFX();

    // Active gameplay HUD (hidden on Title screen)
    if (gameState !== STATE.TITLE) {
      renderHUD();
    }

    ctx.restore();
  }

  function renderManorFloors() {
    const T = manor.tileSize;
    const startCol = Math.max(0, Math.floor(camera.x / T) - 1);
    const endCol = Math.min(manor.cols - 1, Math.ceil((camera.x + VIEW_W) / T) + 1);
    const startRow = Math.max(0, Math.floor(camera.y / T) - 1);
    const endRow = Math.min(manor.rows - 1, Math.ceil((camera.y + VIEW_H) / T) + 1);

    for (let r = startRow; r <= endRow; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const ch = manor.tiles[r][c];
        const x = c * T;
        const y = r * T;

        if (ch === "s") {
          // Cold aged stone tiles
          ctx.fillStyle = (r + c) % 2 === 0 ? "#20222a" : "#1a1c24";
          ctx.fillRect(x, y, T, T);
          ctx.strokeStyle = "rgba(8, 9, 14, 0.55)";
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
        } else if (ch === "c") {
          // Level-themed worn manor carpet
          ctx.fillStyle = (r + c) % 2 === 0 ? currentLevel.theme.carpetA : currentLevel.theme.carpetB;
          ctx.fillRect(x, y, T, T);
          ctx.fillStyle = "rgba(224, 183, 116, 0.08)";
          ctx.fillRect(x + 4, y + 4, T - 8, T - 8);
        } else if (ch === "G") {
          // Front Gate threshold
          ctx.fillStyle = keysCollected >= TOTAL_KEYS ? "#1c3326" : "#22161b";
          ctx.fillRect(x, y, T, T);
        } else {
          // Dark weathered hardwood planks
          ctx.fillStyle = r % 2 === 0 ? "#231a15" : "#1e1612";
          ctx.fillRect(x, y, T, T);
          ctx.strokeStyle = "rgba(10, 7, 5, 0.48)";
          ctx.beginPath();
          ctx.moveTo(x, y + T * 0.5);
          ctx.lineTo(x + T, y + T * 0.5);
          ctx.moveTo(x + T * ((c + r) % 2 === 0 ? 0.35 : 0.72), y);
          ctx.lineTo(x + T * ((c + r) % 2 === 0 ? 0.35 : 0.72), y + T * 0.5);
          ctx.stroke();
        }
      }
    }
  }

  function renderRoomOverlaysAndWindows() {
    const T = manor.tileSize;
    const accent = currentLevel.theme.accent;

    // Subtle dark gradient wash, glowing outline & etched Georgia room label per room
    for (let i = 0; i < manor.rooms.length; i++) {
      const rm = manor.rooms[i];
      const rx = rm.x1 * T;
      const ry = rm.y1 * T;
      const rw = (rm.x2 - rm.x1 + 1) * T;
      const rh = (rm.y2 - rm.y1 + 1) * T;

      // Skip off-screen rooms
      if (rx + rw < camera.x - 40 || rx > camera.x + VIEW_W + 40 || ry + rh < camera.y - 40 || ry > camera.y + VIEW_H + 40) {
        continue;
      }

      // Soft dark vignette gradient inside each room
      const grad = ctx.createRadialGradient(
        rx + rw / 2, ry + rh / 2, Math.min(rw, rh) * 0.12,
        rx + rw / 2, ry + rh / 2, Math.max(rw, rh) * 0.72
      );
      grad.addColorStop(0, "rgba(0, 0, 0, 0)");
      grad.addColorStop(1, "rgba(4, 2, 10, 0.42)");
      ctx.fillStyle = grad;
      ctx.fillRect(rx, ry, rw, rh);

      // Glowing room outline border
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx + 2, ry + 2, rw - 4, rh - 4);
      ctx.restore();

      // Subtle room label etched in Georgia serif
      ctx.save();
      ctx.font = '600 13px Georgia, "Times New Roman", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.28;
      ctx.fillText(rm.name, rx + rw / 2, ry + rh / 2);
      ctx.restore();
    }

    // Moonlit gothic windows along the north exterior wall (row 0)
    const winCols = [4, 7, 15, 20, 28, 31];
    for (let i = 0; i < winCols.length; i++) {
      const wx = winCols[i] * T + T * 0.5;
      const wy = T;
      if (wx < camera.x - 80 || wx > camera.x + VIEW_W + 80) continue;

      // Soft moonlight shaft onto the floor
      const beam = ctx.createLinearGradient(wx, wy, wx, wy + T * 2.6);
      beam.addColorStop(0, "rgba(210, 224, 255, 0.22)");
      beam.addColorStop(0.6, "rgba(180, 198, 245, 0.06)");
      beam.addColorStop(1, "rgba(180, 198, 245, 0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(wx - 12, wy);
      ctx.lineTo(wx + 12, wy);
      ctx.lineTo(wx + 24, wy + T * 2.6);
      ctx.lineTo(wx - 24, wy + T * 2.6);
      ctx.closePath();
      ctx.fill();

      // Glowing arched window pane on wall edge
      ctx.fillStyle = "rgba(210, 228, 255, 0.65)";
      ctx.beginPath();
      ctx.arc(wx, wy - 14, 7, Math.PI, 0);
      ctx.lineTo(wx + 7, wy - 3);
      ctx.lineTo(wx - 7, wy - 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#181320";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(wx, wy - 21);
      ctx.lineTo(wx, wy - 3);
      ctx.moveTo(wx - 7, wy - 10);
      ctx.lineTo(wx + 7, wy - 10);
      ctx.stroke();
    }
  }

  function renderDecals() {
    for (let i = 0; i < manor.decals.length; i++) {
      const d = manor.decals[i];
      if (d.x < camera.x - 30 || d.x > camera.x + VIEW_W + 30 || d.y < camera.y - 30 || d.y > camera.y + VIEW_H + 30) {
        continue;
      }
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);
      ctx.scale(d.scale, d.scale);
      if (d.type === "blood") {
        ctx.fillStyle = "rgba(92, 14, 22, 0.62)";
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 7, 0.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.type === "crack") {
        ctx.strokeStyle = "rgba(8, 6, 8, 0.55)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-8, -3);
        ctx.lineTo(0, 1);
        ctx.lineTo(9, -2);
        ctx.stroke();
      } else {
        ctx.fillStyle = "rgba(210, 198, 174, 0.35)";
        ctx.fillRect(-5, -3.5, 10, 7);
      }
      ctx.restore();
    }
  }

  function renderManorWalls() {
    const T = manor.tileSize;
    const startCol = Math.max(0, Math.floor(camera.x / T) - 1);
    const endCol = Math.min(manor.cols - 1, Math.ceil((camera.x + VIEW_W) / T) + 1);
    const startRow = Math.max(0, Math.floor(camera.y / T) - 1);
    const endRow = Math.min(manor.rows - 1, Math.ceil((camera.y + VIEW_H) / T) + 1);

    for (let r = startRow; r <= endRow; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const ch = manor.tiles[r][c];
        const x = c * T;
        const y = r * T;

        if (ch === "#") {
          // Gothic stone wall with bevelled cap
          ctx.fillStyle = "#100e14";
          ctx.fillRect(x, y, T, T);
          ctx.fillStyle = "#1b1822";
          ctx.fillRect(x + 2, y + 2, T - 4, T - 8);
          ctx.fillStyle = "#29232f";
          ctx.fillRect(x + 2, y + 2, T - 4, 4);
          ctx.strokeStyle = "#08070a";
          ctx.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
        } else if (ch === "T") {
          // Furniture blocks (heavy oak tables / bookshelves)
          ctx.fillStyle = "rgba(0,0,0,0.45)";
          ctx.fillRect(x + 4, y + 8, T - 2, T - 4);
          ctx.fillStyle = "#352218";
          ctx.fillRect(x + 3, y + 3, T - 6, T - 6);
          ctx.fillStyle = "#4c3123";
          ctx.fillRect(x + 6, y + 6, T - 12, T - 12);
          ctx.strokeStyle = "#1c110c";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 3, y + 3, T - 6, T - 6);
        } else if (ch === "O") {
          // Level-specific barricades / obstacles
          ctx.fillStyle = "rgba(0,0,0,0.5)";
          ctx.fillRect(x + 5, y + 8, T - 4, T - 5);
          ctx.fillStyle = currentLevel.theme.obstacleFill;
          ctx.fillRect(x + 4, y + 4, T - 8, T - 8);
          ctx.strokeStyle = currentLevel.theme.obstacleTrim;
          ctx.lineWidth = 1.8;
          ctx.strokeRect(x + 4, y + 4, T - 8, T - 8);
          ctx.beginPath();
          ctx.moveTo(x + 6, y + 6);
          ctx.lineTo(x + T - 6, y + T - 6);
          ctx.moveTo(x + T - 6, y + 6);
          ctx.lineTo(x + 6, y + T - 6);
          ctx.stroke();
        } else if (ch === "G") {
          // Locked or Unlocked Iron Front Gate
          const unlocked = keysCollected >= TOTAL_KEYS;
          ctx.fillStyle = unlocked ? "rgba(86, 168, 120, 0.25)" : "#2a1a1f";
          ctx.fillRect(x, y + 6, T, T - 8);
          ctx.strokeStyle = unlocked ? "#7ed49e" : "#8b7060";
          ctx.lineWidth = 3;
          for (let b = 6; b < T; b += 9) {
            ctx.beginPath();
            ctx.moveTo(x + b, y + 4);
            ctx.lineTo(x + b, y + T - 2);
            ctx.stroke();
          }
          if (!unlocked) {
            ctx.fillStyle = "#d9a056";
            ctx.fillRect(x + T / 2 - 4, y + T / 2 - 4, 8, 8);
          }
        }
      }
    }
  }

  function renderWardrobes() {
    for (let i = 0; i < manor.wardrobes.length; i++) {
      const w = manor.wardrobes[i];
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.fillStyle = "#2b1c1c";
      ctx.fillRect(-13, -15, 26, 30);
      ctx.strokeStyle = "#5c3f34";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-13, -15, 26, 30);
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 14);
      ctx.stroke();
      ctx.fillStyle = "#c9a461";
      ctx.beginPath();
      ctx.arc(-3, 0, 1.5, 0, Math.PI * 2);
      ctx.arc(3, 0, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function renderCandelabras() {
    for (let i = 0; i < manor.candelabras.length; i++) {
      const c = manor.candelabras[i];
      const flicker = 0.8 + 0.2 * Math.sin(worldTime * 8.5 + c.phase);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.fillStyle = "#52412c";
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 188, 92, ${0.85 * flicker})`;
      ctx.beginPath();
      ctx.arc(0, -2, 3 * flicker, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff6d6";
      ctx.beginPath();
      ctx.arc(0, -2, 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function renderPickups() {
    // Glowing Mystery Clues / Brass Keys
    for (let i = 0; i < manor.keys.length; i++) {
      const k = manor.keys[i];
      if (k.collected) continue;
      const bob = Math.sin(worldTime * 3.8 + k.pulse) * 3;
      const ringPhase = (worldTime * 1.15 + i * 0.35) % 1;
      const ringRadius = 10 + ringPhase * 22;

      ctx.save();
      ctx.translate(k.x, k.y + bob);

      // Expanding pulsing beacon ring
      ctx.strokeStyle = `rgba(248, 210, 108, ${(1 - ringPhase) * 0.65})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Soft golden halo
      const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
      halo.addColorStop(0, "rgba(255, 224, 128, 0.78)");
      halo.addColorStop(0.5, "rgba(245, 198, 86, 0.28)");
      halo.addColorStop(1, "rgba(245, 204, 98, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();

      // Orbiting sparkles
      for (let s = 0; s < 3; s++) {
        const ang = worldTime * 2.4 + k.pulse + (s * Math.PI * 2) / 3;
        const sx = Math.cos(ang) * 14;
        const sy = Math.sin(ang) * 10;
        ctx.fillStyle = "#fff5cc";
        ctx.beginPath();
        ctx.arc(sx, sy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Key silhouette
      ctx.rotate(-0.45);
      ctx.strokeStyle = "#f2c863";
      ctx.fillStyle = "#f2c863";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(-6, 0, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-1, 0);
      ctx.lineTo(11, 0);
      ctx.moveTo(6, 0);
      ctx.lineTo(6, 4.5);
      ctx.moveTo(9.5, 0);
      ctx.lineTo(9.5, 3.8);
      ctx.stroke();
      ctx.restore();

      // Subtle floating '?' mystery glint or investigation progress bar above clue
      if (investigateTarget === k && investigateProgress > 0) {
        const pct = Math.max(0, Math.min(1, investigateProgress / INVESTIGATE_DURATION));
        const bw = 46;
        const bh = 6;
        ctx.save();
        ctx.fillStyle = "rgba(10, 6, 18, 0.88)";
        ctx.strokeStyle = "#f2c863";
        ctx.lineWidth = 1;
        ctx.fillRect(k.x - bw / 2, k.y + bob - 28, bw, bh);
        ctx.fillStyle = "#f2c863";
        ctx.fillRect(k.x - bw / 2 + 1, k.y + bob - 27, (bw - 2) * pct, bh - 2);
        ctx.strokeRect(k.x - bw / 2, k.y + bob - 28, bw, bh);
        ctx.restore();
      } else {
        ctx.save();
        ctx.font = '700 10px Georgia, serif';
        ctx.textAlign = "center";
        ctx.fillStyle = `rgba(255, 236, 170, ${0.6 + 0.4 * Math.sin(worldTime * 5 + i)})`;
        ctx.fillText("?", k.x, k.y + bob - 18);
        ctx.restore();
      }
    }

    // Batteries
    for (let i = 0; i < manor.batteries.length; i++) {
      const b = manor.batteries[i];
      if (b.collected) continue;
      ctx.save();
      ctx.translate(b.x, b.y + Math.sin(worldTime * 3 + i) * 2);
      ctx.fillStyle = "#223442";
      ctx.strokeStyle = "#76c4e8";
      ctx.lineWidth = 1.6;
      ctx.fillRect(-6, -8, 12, 16);
      ctx.strokeRect(-6, -8, 12, 16);
      ctx.fillStyle = "#76c4e8";
      ctx.fillRect(-3, -10, 6, 3);
      ctx.fillRect(-3, -2, 6, 6);
      ctx.restore();
    }

    // Medkits / Bandages
    for (let i = 0; i < manor.medkits.length; i++) {
      const m = manor.medkits[i];
      if (m.collected) continue;
      ctx.save();
      ctx.translate(m.x, m.y + Math.sin(worldTime * 2.6 + i) * 2);
      ctx.fillStyle = "#dfd7cf";
      ctx.fillRect(-8, -6, 16, 12);
      ctx.strokeStyle = "#5b1920";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-8, -6, 16, 12);
      ctx.fillStyle = "#bf2636";
      ctx.fillRect(-2, -4, 4, 8);
      ctx.fillRect(-4, -2, 8, 4);
      ctx.restore();
    }
  }

  function renderPlayer() {
    if (!player || player.hiding) return;
    const blink = player.invulnTimer > 0 && Math.floor(worldTime * 16) % 2 === 0;
    if (blink) return;

    const bob = player.moving ? Math.sin(player.bobPhase) * 1.4 : 0;

    ctx.save();
    ctx.translate(player.x, player.y + bob);

    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 7, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(player.angle);

    // Trench coat shoulders
    ctx.fillStyle = player.coatColor || "#4d5563";
    ctx.beginPath();
    ctx.ellipse(-1, 0, 9.5, 11.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1c2026";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Flashlight arm
    ctx.fillStyle = "#2b2f38";
    ctx.fillRect(6, 4, 9, 4);
    ctx.fillStyle = player.flashlightOn ? "#fff5d2" : "#555";
    ctx.fillRect(14, 4.5, 2, 3);

    // Head
    ctx.fillStyle = "#d9c2ae";
    ctx.beginPath();
    ctx.arc(1, 0, 6.4, 0, Math.PI * 2);
    ctx.fill();
    // Hair
    ctx.fillStyle = "#241916";
    ctx.beginPath();
    ctx.arc(-1, 0, 6.2, Math.PI * 0.55, Math.PI * 1.45);
    ctx.fill();

    ctx.restore();
  }

  function renderEnemies() {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active) continue;

      // Shadowy trail wisps tinted per ghost style
      const st = e.style || GHOST_STYLES.wraith;
      for (let t = 0; t < e.trail.length; t++) {
        const pt = e.trail[t];
        const ratio = t / e.trail.length;
        ctx.fillStyle = `${st.trail}${pt.a * ratio * 0.62})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 6 + ratio * 10, 0, Math.PI * 2);
        ctx.fill();
      }

      const hover = Math.sin(e.hoverPhase) * (e.isBoss ? 6.5 : st.hoverAmp);
      ctx.save();
      ctx.translate(e.x, e.y + hover);

      if (e.isBoss) {
        // THE DARK LORD unique towering boss visuals
        const bAura = ctx.createRadialGradient(0, 0, 8, 0, 0, 62);
        bAura.addColorStop(0, "rgba(218, 42, 86, 0.62)");
        bAura.addColorStop(0.55, "rgba(138, 36, 198, 0.34)");
        bAura.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = bAura;
        ctx.beginPath();
        ctx.arc(0, 0, 62, 0, Math.PI * 2);
        ctx.fill();

        // Orbiting dark ember runes
        for (let r = 0; r < 4; r++) {
          const ang = worldTime * 2.2 + (r * Math.PI * 2) / 4;
          ctx.fillStyle = "#ffe07d";
          ctx.beginPath();
          ctx.arc(Math.cos(ang) * 34, Math.sin(ang) * 26, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }

        // Giant obsidian-crimson cloak
        ctx.fillStyle = "#160612";
        ctx.strokeStyle = "#e34662";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -34);
        ctx.bezierCurveTo(30, -24, 34, 12, 22, 34);
        ctx.lineTo(10, 24 + Math.sin(e.hoverPhase * 1.8) * 5);
        ctx.lineTo(0, 38);
        ctx.lineTo(-10, 24 + Math.cos(e.hoverPhase * 1.5) * 5);
        ctx.lineTo(-22, 34);
        ctx.bezierCurveTo(-34, 12, -30, -24, 0, -34);
        ctx.fill();
        ctx.stroke();

        // Horned shadow crown
        ctx.fillStyle = "#f2c863";
        ctx.beginPath();
        ctx.moveTo(-12, -26);
        ctx.lineTo(-18, -42);
        ctx.lineTo(-5, -31);
        ctx.lineTo(0, -45);
        ctx.lineTo(5, -31);
        ctx.lineTo(18, -42);
        ctx.lineTo(12, -26);
        ctx.closePath();
        ctx.fill();

        // Blazing eyes
        ctx.fillStyle = e.stunTimer > 0 ? "#8ce8ff" : "#ffea70";
        ctx.beginPath();
        ctx.ellipse(-8, -10, 4.2, 2.8, -0.2, 0, Math.PI * 2);
        ctx.ellipse(8, -10, 4.2, 2.8, 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
        continue;
      }

      // Eerie glowing aura
      const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
      if (e.state === "chase") {
        aura.addColorStop(0, "rgba(235, 36, 56, 0.52)");
        aura.addColorStop(1, "rgba(235, 36, 56, 0)");
      } else {
        aura.addColorStop(0, st.auraCalm);
        aura.addColorStop(1, "rgba(0, 0, 0, 0)");
      }
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 38, 0, Math.PI * 2);
      ctx.fill();

      // Tattered cloak body
      ctx.fillStyle = st.cloak;
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.bezierCurveTo(16, -12, 18, 6, 12, 17);
      ctx.lineTo(5, 11 + Math.sin(e.hoverPhase * 1.6) * 3);
      ctx.lineTo(0, 19);
      ctx.lineTo(-5, 11 + Math.cos(e.hoverPhase * 1.4) * 3);
      ctx.lineTo(-12, 17);
      ctx.bezierCurveTo(-18, 6, -16, -12, 0, -18);
      ctx.fill();

      // Glowing hollow eyes oriented slightly toward movement
      const eyeOffsetX = Math.cos(e.angle) * 3.5;
      const eyeOffsetY = Math.sin(e.angle) * 2.5 - 5;
      ctx.fillStyle = e.state === "chase" ? "#ff3b4a" : st.eyeCalm;
      ctx.beginPath();
      ctx.arc(eyeOffsetX - 3.6, eyeOffsetY, 2.1, 0, Math.PI * 2);
      ctx.arc(eyeOffsetX + 3.6, eyeOffsetY, 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function updateMovingObstacles(dt) {
    if (!manor.movingObstacles) return;
    for (let i = 0; i < manor.movingObstacles.length; i++) {
      const o = manor.movingObstacles[i];
      o.x += o.vx * dt;
      o.y += o.vy * dt;

      // Boundary detection & direction reversal
      if (o.vx !== 0) {
        if (o.x <= o.minX) { o.x = o.minX; o.vx = Math.abs(o.vx); }
        else if (o.x + o.w >= o.maxX) { o.x = o.maxX - o.w; o.vx = -Math.abs(o.vx); }
      }
      if (o.vy !== 0) {
        if (o.y <= o.minY) { o.y = o.minY; o.vy = Math.abs(o.vy); }
        else if (o.y + o.h >= o.maxY) { o.y = o.maxY - o.h; o.vy = -Math.abs(o.vy); }
      }

      // Circle vs AABB collision with player
      if (!player.hiding && player.invulnTimer <= 0) {
        const cx = Math.max(o.x, Math.min(player.x, o.x + o.w));
        const cy = Math.max(o.y, Math.min(player.y, o.y + o.h));
        const dx = player.x - cx;
        const dy = player.y - cy;
        if (dx * dx + dy * dy < player.radius * player.radius) {
          player.hearts = Math.max(0, player.hearts - 1);
          player.health = Math.round((player.hearts / player.maxHearts) * player.maxHealth);
          damageTaken += 1;
          player.invulnTimer = 2.0;
          damageFlash = 0.85;
          shakeMag = 9;
          bloodRipples.push({ x: player.x, y: player.y, r: 8, life: 0.7 });
          if (player.hearts <= 0) {
            triggerGameOver("CRUSHED BY HAUNTED BARRIER");
            return;
          } else {
            player.x = manor.playerSpawn.x;
            player.y = manor.playerSpawn.y;
            resolveCircleWorldCollision(player);
            audio.playDamage();
            showToast(`BARRIER HIT! ${player.hearts}/${player.maxHearts} HEARTS LEFT`, "#ff4d63", 2.2);
          }
        }
      }
    }
  }

  function renderMovingObstacles() {
    if (!manor.movingObstacles) return;
    const accent = currentLevel.theme.accent;
    for (let i = 0; i < manor.movingObstacles.length; i++) {
      const o = manor.movingObstacles[i];
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.48)";
      ctx.fillRect(o.x + 3, o.y + 5, o.w, o.h);
      ctx.fillStyle = "#1c1226";
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1);
      ctx.fillStyle = "#ff4d63";
      ctx.fillRect(o.x + o.w / 2 - 4, o.y + o.h / 2 - 2, 8, 4);
      ctx.restore();
    }
  }

  function updateBossAttacks(dt) {
    // Locate active Dark Lord boss
    const boss = enemies.find((e) => e.isBoss && e.active);
    if (boss && boss.stunTimer <= 0) {
      bossAttackTimer -= dt;
      if (bossAttackTimer <= 0) {
        bossAttackTimer = 3.4;
        if (bossNextAttackShock) {
          bossShockwaves.push({ x: boss.x, y: boss.y, r: 16, maxR: 185, life: 1.05, hitPlayer: false });
          spawnParticles(boss.x, boss.y, 18, ["#ff3b5c", "#e05cff", "#ffe07d"], 60, 175, 2.5, 5, 0.7);
          audio.playChaseSting();
          showToast("WARNING: DARK LORD SHOCKWAVE!", "#ff4d63", 1.8);
        } else {
          const baseAng = Math.atan2(player.y - boss.y, player.x - boss.x);
          [-0.22, 0, 0.22].forEach((offset) => {
            const a = baseAng + offset;
            bossProjectiles.push({
              x: boss.x + Math.cos(a) * 24,
              y: boss.y + Math.sin(a) * 24,
              vx: Math.cos(a) * 195,
              vy: Math.sin(a) * 195,
              r: 7,
              life: 3.5,
            });
          });
          audio.playLocked();
          showToast("WARNING: DARK ORBS INCOMING!", "#e38aff", 1.6);
        }
        bossNextAttackShock = !bossNextAttackShock;
      }
    }

    // Update projectiles & collision
    for (let i = bossProjectiles.length - 1; i >= 0; i--) {
      const p = bossProjectiles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const col = Math.floor(p.x / manor.tileSize);
      const row = Math.floor(p.y / manor.tileSize);
      if (p.life <= 0 || isSolidTile(col, row)) {
        spawnParticles(p.x, p.y, 6, ["#e05cff", "#ff4d63"], 30, 90, 1.8, 3.2, 0.35);
        bossProjectiles.splice(i, 1);
        continue;
      }
      if (!player.hiding && player.invulnTimer <= 0 && Math.hypot(player.x - p.x, player.y - p.y) < player.radius + p.r) {
        bossProjectiles.splice(i, 1);
        player.hearts = Math.max(0, player.hearts - 1);
        player.health = Math.round((player.hearts / player.maxHearts) * player.maxHealth);
        damageTaken += 1;
        player.invulnTimer = 2.0;
        damageFlash = 0.9;
        shakeMag = 10;
        bloodRipples.push({ x: player.x, y: player.y, r: 8, life: 0.7 });
        spawnParticles(player.x, player.y, 18, ["#ff3b5c", "#e05cff"], 60, 180, 2, 4.5, 0.7);
        if (player.hearts <= 0) {
          triggerGameOver("SLAIN BY DARK LORD ORB");
          return;
        }
        player.x = manor.playerSpawn.x;
        player.y = manor.playerSpawn.y;
        resolveCircleWorldCollision(player);
        audio.playDamage();
        showToast(`DARK ORB HIT! ${player.hearts}/${player.maxHearts} HEARTS`, "#ff4d63", 2.0);
      }
    }

    // Update ground shockwaves & ring collision
    for (let i = bossShockwaves.length - 1; i >= 0; i--) {
      const sw = bossShockwaves[i];
      sw.life -= dt;
      sw.r += dt * 165;
      if (sw.life <= 0 || sw.r >= sw.maxR) {
        bossShockwaves.splice(i, 1);
        continue;
      }
      const d = Math.hypot(player.x - sw.x, player.y - sw.y);
      if (!sw.hitPlayer && !player.hiding && player.invulnTimer <= 0 && Math.abs(d - sw.r) < player.radius + 7) {
        sw.hitPlayer = true;
        player.hearts = Math.max(0, player.hearts - 1);
        player.health = Math.round((player.hearts / player.maxHearts) * player.maxHealth);
        damageTaken += 1;
        player.invulnTimer = 2.0;
        damageFlash = 0.92;
        shakeMag = 11;
        bloodRipples.push({ x: player.x, y: player.y, r: 8, life: 0.75 });
        spawnParticles(player.x, player.y, 20, ["#ff3b5c", "#ffe07d", "#e05cff"], 60, 190, 2, 4.8, 0.75);
        if (player.hearts <= 0) {
          triggerGameOver("SHATTERED BY SHOCKWAVE");
          return;
        }
        player.x = manor.playerSpawn.x;
        player.y = manor.playerSpawn.y;
        resolveCircleWorldCollision(player);
        audio.playDamage();
        showToast(`SHOCKWAVE HIT! ${player.hearts}/${player.maxHearts} HEARTS`, "#ff4d63", 2.0);
      }
    }
  }

  function renderBossAttacks() {
    // Ground shockwaves
    for (let i = 0; i < bossShockwaves.length; i++) {
      const sw = bossShockwaves[i];
      const a = Math.max(0, sw.life / 1.05);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 59, 92, ${0.88 * a})`;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(224, 92, 255, ${0.55 * a})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, Math.max(2, sw.r - 8), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Dark orb projectiles
    for (let i = 0; i < bossProjectiles.length; i++) {
      const p = bossProjectiles[i];
      ctx.save();
      const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, 15);
      g.addColorStop(0, "rgba(255, 224, 255, 0.95)");
      g.addColorStop(0.45, "rgba(218, 52, 198, 0.72)");
      g.addColorStop(1, "rgba(218, 52, 198, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff0ff";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function renderBloodRipples() {
    for (let i = 0; i < bloodRipples.length; i++) {
      const r = bloodRipples[i];
      ctx.strokeStyle = `rgba(210, 34, 48, ${r.life})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function renderDustMotes() {
    for (let i = 0; i < dustMotes.length; i++) {
      const m = dustMotes[i];
      if (m.x < camera.x || m.x > camera.x + VIEW_W || m.y < camera.y || m.y > camera.y + VIEW_H) continue;
      ctx.fillStyle = `rgba(232, 222, 200, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function renderLightingOverlay() {
    // Base pitch-indigo darkness (lighter on Title screen & during lightning flashes)
    const baseDark =
      gameState === STATE.TITLE
        ? 0.68
        : Math.max(0.28, 0.93 - lightningAlpha);

    lightCtx.globalCompositeOperation = "source-over";
    lightCtx.clearRect(0, 0, VIEW_W, VIEW_H);
    lightCtx.fillStyle = gameState === STATE.TITLE ? "rgba(10, 4, 18, 0.68)" : currentLevel.theme.fogColor;
    lightCtx.fillRect(0, 0, VIEW_W, VIEW_H);

    // Cut out light sources
    lightCtx.globalCompositeOperation = "destination-out";

    // Flickering warm candelabra pools
    for (let i = 0; i < manor.candelabras.length; i++) {
      const c = manor.candelabras[i];
      const sx = c.x - camera.x;
      const sy = c.y - camera.y;
      if (sx < -120 || sx > VIEW_W + 120 || sy < -120 || sy > VIEW_H + 120) continue;
      const r = 92 + Math.sin(worldTime * 7.2 + c.phase) * 9;
      const g = lightCtx.createRadialGradient(sx, sy, 6, sx, sy, r);
      g.addColorStop(0, "rgba(0,0,0,0.88)");
      g.addColorStop(0.55, "rgba(0,0,0,0.36)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      lightCtx.fillStyle = g;
      lightCtx.beginPath();
      lightCtx.arc(sx, sy, r, 0, Math.PI * 2);
      lightCtx.fill();
    }

    // Subtle key shimmer visible in dark rooms
    for (let i = 0; i < manor.keys.length; i++) {
      const k = manor.keys[i];
      if (k.collected) continue;
      const sx = k.x - camera.x;
      const sy = k.y - camera.y;
      const g = lightCtx.createRadialGradient(sx, sy, 4, sx, sy, 74);
      g.addColorStop(0, "rgba(0,0,0,0.9)");
      g.addColorStop(0.55, "rgba(0,0,0,0.42)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      lightCtx.fillStyle = g;
      lightCtx.beginPath();
      lightCtx.arc(sx, sy, 74, 0, Math.PI * 2);
      lightCtx.fill();
    }

    // Exit gate glow
    const gateX = manor.exitZone.centerX - camera.x;
    const gateY = manor.exitZone.centerY - camera.y;
    const gateR = keysCollected >= TOTAL_KEYS ? 155 : 70;
    const gateGrad = lightCtx.createRadialGradient(gateX, gateY, 8, gateX, gateY, gateR);
    gateGrad.addColorStop(0, "rgba(0,0,0,0.85)");
    gateGrad.addColorStop(1, "rgba(0,0,0,0)");
    lightCtx.fillStyle = gateGrad;
    lightCtx.beginPath();
    lightCtx.arc(gateX, gateY, gateR, 0, Math.PI * 2);
    lightCtx.fill();

    // Player proximity glow & directional flashlight cone
    if (gameState !== STATE.TITLE && player) {
      const px = player.x - camera.x;
      const py = player.y - camera.y;
      const haloR = player.hiding ? 44 : 88;
      const pGrad = lightCtx.createRadialGradient(px, py, 6, px, py, haloR);
      pGrad.addColorStop(0, player.hiding ? "rgba(0,0,0,0.52)" : "rgba(0,0,0,0.78)");
      pGrad.addColorStop(1, "rgba(0,0,0,0)");
      lightCtx.fillStyle = pGrad;
      lightCtx.beginPath();
      lightCtx.arc(px, py, haloR, 0, Math.PI * 2);
      lightCtx.fill();

      if (player.flashlightOn && !player.hiding && player.flickerFactor > 0.05) {
        const beamLen = 305;
        const spread = 0.44;
        lightCtx.save();
        lightCtx.translate(px, py);
        lightCtx.rotate(player.angle);
        const beam = lightCtx.createRadialGradient(12, 0, 10, 12, 0, beamLen);
        beam.addColorStop(0, `rgba(0,0,0,${0.98 * player.flickerFactor})`);
        beam.addColorStop(0.6, `rgba(0,0,0,${0.72 * player.flickerFactor})`);
        beam.addColorStop(1, "rgba(0,0,0,0)");
        lightCtx.fillStyle = beam;
        lightCtx.beginPath();
        lightCtx.moveTo(4, 0);
        lightCtx.arc(4, 0, beamLen, -spread, spread);
        lightCtx.closePath();
        lightCtx.fill();
        lightCtx.restore();
      }
    }

    // Composite darkness onto main canvas
    ctx.drawImage(lightCanvas, 0, 0);

    // Warm additive flashlight tint for realism
    if (gameState !== STATE.TITLE && player && player.flashlightOn && !player.hiding) {
      const px = player.x - camera.x;
      const py = player.y - camera.y;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(px, py);
      ctx.rotate(player.angle);
      const tint = ctx.createRadialGradient(12, 0, 4, 12, 0, 290);
      tint.addColorStop(0, `rgba(255, 232, 186, ${0.18 * player.flickerFactor})`);
      tint.addColorStop(0.55, `rgba(255, 210, 145, ${0.06 * player.flickerFactor})`);
      tint.addColorStop(1, "rgba(255, 210, 145, 0)");
      ctx.fillStyle = tint;
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.arc(4, 0, 290, -0.43, 0.43);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function renderAtmosphereFX() {
    // Proximity crimson pulse & interference when Wraith is near
    let threat = 0;
    if (gameState === STATE.PLAYING && player) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.active) continue;
        const d = Math.hypot(player.x - e.x, player.y - e.y);
        threat = Math.max(threat, Math.max(0, 1 - d / 320));
      }
    }

    const pulse = (Math.sin(worldTime * 8) * 0.5 + 0.5) * threat * 0.28 + damageFlash * 0.45;
    if (pulse > 0.01) {
      const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.25, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.62);
      g.addColorStop(0, "rgba(180, 18, 30, 0)");
      g.addColorStop(1, `rgba(165, 16, 28, ${Math.min(0.68, pulse)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }

    // Subtle analog static bars when threat is very high
    if (threat > 0.35 && gameState === STATE.PLAYING) {
      const count = Math.floor(threat * 9);
      for (let i = 0; i < count; i++) {
        const y = Math.random() * VIEW_H;
        const h = 1 + Math.random() * 2;
        ctx.fillStyle = `rgba(255, 255, 255, ${0.03 + Math.random() * threat * 0.08})`;
        ctx.fillRect(0, y, VIEW_W, h);
      }
    }

    // Wardrobe peephole vignette when hiding
    if (player && player.hiding && gameState === STATE.PLAYING) {
      ctx.fillStyle = "rgba(0,0,0,0.68)";
      ctx.fillRect(0, 0, VIEW_W * 0.28, VIEW_H);
      ctx.fillRect(VIEW_W * 0.72, 0, VIEW_W * 0.28, VIEW_H);
      ctx.fillStyle = "rgba(0,0,0,0.52)";
      ctx.fillRect(0, 0, VIEW_W, 42);
      ctx.fillRect(0, VIEW_H - 42, VIEW_W, 42);
      // Slats
      ctx.fillStyle = "rgba(0,0,0,0.72)";
      for (let x = VIEW_W * 0.32; x < VIEW_W * 0.7; x += 68) {
        ctx.fillRect(x, 0, 10, VIEW_H);
      }
    }

    // Brief lightning wash
    if (lightningAlpha > 0.01) {
      ctx.fillStyle = `rgba(210, 224, 255, ${lightningAlpha * 0.28})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  function renderHUD() {
    ctx.save();

    // Top-left status panel
    ctx.fillStyle = "rgba(10, 6, 18, 0.80)";
    ctx.strokeStyle = currentLevel.theme.hudBorder || "rgba(168, 102, 232, 0.48)";
    ctx.lineWidth = 1.2;
    ctx.fillRect(16, 14, 214, 114);
    ctx.strokeRect(16.5, 14.5, 213, 113);

    const drawBar = (y, label, val, max, color, lowColor) => {
      const pct = Math.max(0, Math.min(1, val / max));
      ctx.font = "600 10px Consolas, monospace";
      ctx.fillStyle = "#e6daf2";
      ctx.textAlign = "left";
      ctx.fillText(label, 26, y + 8);
      ctx.textAlign = "right";
      ctx.fillText(`${Math.round(val)}%`, 220, y + 8);
      ctx.fillStyle = "rgba(255,255,255,0.10)";
      ctx.fillRect(26, y + 12, 194, 6);
      ctx.fillStyle = pct < 0.28 && lowColor ? lowColor : color;
      ctx.fillRect(26, y + 12, 194 * pct, 6);
    };

    // 3-Heart Health row
    ctx.font = "600 10px Consolas, monospace";
    ctx.fillStyle = "#e6daf2";
    ctx.textAlign = "left";
    ctx.fillText("HEARTS", 26, 30);
    ctx.textAlign = "right";
    ctx.font = "700 14px Georgia, serif";
    for (let h = 0; h < player.maxHearts; h++) {
      ctx.fillStyle = h < player.hearts ? "#ff3b5c" : "rgba(255, 255, 255, 0.16)";
      ctx.fillText("♥", 184 + h * 18, 32);
    }
    drawBar(44, "STAMINA", player.stamina, player.maxStamina, "#6fa887", "#d9a056");
    drawBar(66, player.flashlightOn ? "LIGHT ON" : "LIGHT OFF", player.battery, player.maxBattery, "#e8c26b", "#df3a4b");

    // Clues / Keys row
    ctx.font = "600 10px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.fillStyle = keysCollected >= TOTAL_KEYS ? "#7ed49e" : "#e8c26b";
    ctx.fillText(
      keysCollected >= TOTAL_KEYS ? "GATE UNLOCKED!" : `CLUES: ${keysCollected} / ${TOTAL_KEYS}`,
      26,
      97
    );
    for (let i = 0; i < TOTAL_KEYS; i++) {
      ctx.fillStyle = i < keysCollected ? "#f2c863" : "rgba(255,255,255,0.12)";
      ctx.strokeStyle = i < keysCollected ? "#fff1be" : "rgba(242,200,99,0.4)";
      ctx.beginPath();
      ctx.arc(146 + i * 13, 93, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Score & Level row
    ctx.font = "600 10px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.fillStyle = "#f0e8f7";
    ctx.fillText(`SCORE: ${score}`, 26, 117);
    ctx.textAlign = "right";
    ctx.fillStyle = currentLevel.theme.accent;
    ctx.fillText(`LVL ${currentLevel.number}/${LEVELS.length}`, 220, 117);

    // Top-center Boss Health Bar
    const bw = 240;
    const bx = VIEW_W / 2 - bw / 2;
    ctx.fillStyle = "rgba(10, 6, 18, 0.78)";
    ctx.strokeStyle = "rgba(220, 56, 86, 0.5)";
    ctx.fillRect(bx, 14, bw, 32);
    ctx.strokeRect(bx + 0.5, 14.5, bw - 1, 31);
    ctx.font = "600 10px Georgia, serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "#f6d4dc";
    ctx.fillText(currentLevelIndex === 3 ? "THE DARK LORD" : "THE WRAITH (BOSS)", bx + 8, 26);
    ctx.textAlign = "right";
    ctx.font = "600 10px Consolas, monospace";
    ctx.fillText(
      currentLevelIndex === 3 ? `${bossHealth} / ${maxBossHealth} HP` : `${bossHealth}/${maxBossHealth}`,
      bx + bw - 8,
      26
    );
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.fillRect(bx + 8, 32, bw - 16, 7);
    ctx.fillStyle = bossHealth <= maxBossHealth * 0.3 ? "#ff3b5c" : "#b82848";
    ctx.fillRect(bx + 8, 32, (bw - 16) * Math.max(0, bossHealth / maxBossHealth), 7);

    // Top-right fog-of-war Minimap
    renderMinimap();

    // Directional escape arrow once all 4 keys are found
    if (keysCollected >= TOTAL_KEYS) {
      const dx = manor.exitZone.centerX - player.x;
      const dy = manor.exitZone.centerY - player.y;
      const ang = Math.atan2(dy, dx);
      const ax = VIEW_W / 2 + Math.cos(ang) * 44;
      const ay = VIEW_H - 58;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = "#7ed49e";
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-6, -6);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Room name fade banner
    if (roomBanner.timer > 0) {
      const alpha = Math.min(1, roomBanner.timer * 1.1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '600 18px "Palatino Linotype", Georgia, serif';
      ctx.textAlign = "center";
      ctx.fillStyle = "#f2e7d8";
      ctx.shadowColor = "rgba(0,0,0,0.9)";
      ctx.shadowBlur = 10;
      ctx.fillText(roomBanner.text, VIEW_W / 2, 40);
      ctx.restore();
    }

    // Event Toast
    if (toast.timer > 0) {
      const alpha = Math.min(1, toast.timer * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "600 12px Consolas, monospace";
      ctx.textAlign = "center";
      const metrics = ctx.measureText(toast.text);
      const bw = metrics.width + 26;
      ctx.fillStyle = "rgba(8, 7, 12, 0.78)";
      ctx.fillRect(VIEW_W / 2 - bw / 2, 54, bw, 26);
      ctx.strokeStyle = toast.color;
      ctx.globalAlpha = alpha * 0.65;
      ctx.strokeRect(VIEW_W / 2 - bw / 2 + 0.5, 54.5, bw - 1, 25);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = toast.color;
      ctx.fillText(toast.text, VIEW_W / 2, 71);
      ctx.restore();
    }

    // Bottom contextual prompt
    if (promptText) {
      ctx.font = "600 12px Consolas, monospace";
      ctx.textAlign = "center";
      const w = ctx.measureText(promptText).width + 28;
      ctx.fillStyle = "rgba(8, 7, 12, 0.82)";
      ctx.fillRect(VIEW_W / 2 - w / 2, VIEW_H - 42, w, 26);
      ctx.strokeStyle = "rgba(217, 160, 86, 0.6)";
      ctx.strokeRect(VIEW_W / 2 - w / 2 + 0.5, VIEW_H - 41.5, w - 1, 25);
      ctx.fillStyle = "#f2e7d8";
      ctx.fillText(promptText, VIEW_W / 2, VIEW_H - 25);
    }

    ctx.restore();
  }

  function renderMinimap() {
    const scale = 3.5;
    const mw = manor.cols * scale;
    const mh = manor.rows * scale;
    const ox = VIEW_W - mw - 16;
    const oy = 14;

    ctx.fillStyle = "rgba(6, 6, 10, 0.76)";
    ctx.fillRect(ox - 4, oy - 4, mw + 8, mh + 8);
    ctx.strokeStyle = "rgba(145, 52, 62, 0.42)";
    ctx.strokeRect(ox - 3.5, oy - 3.5, mw + 7, mh + 7);

    for (let r = 0; r < manor.rows; r++) {
      for (let c = 0; c < manor.cols; c++) {
        if (!manor.explored[r][c]) continue;
        const ch = manor.tiles[r][c];
        if (ch === "#") ctx.fillStyle = "#4b4048";
        else if (ch === "G") ctx.fillStyle = keysCollected >= TOTAL_KEYS ? "#7ed49e" : "#c63747";
        else if (ch === "T") ctx.fillStyle = "#3a2920";
        else ctx.fillStyle = "#1b1820";
        ctx.fillRect(ox + c * scale, oy + r * scale, scale, scale);
      }
    }

    // Player dot
    const px = ox + (player.x / manor.tileSize) * scale;
    const py = oy + (player.y / manor.tileSize) * scale;
    ctx.fillStyle = "#f2e7d8";
    ctx.beginPath();
    ctx.arc(px, py, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Timer below minimap (countdown turns crimson under 30s)
    ctx.font = "600 10px Consolas, monospace";
    ctx.textAlign = "right";
    ctx.fillStyle = timeRemaining <= 30 ? "#ff4d63" : currentLevel.theme.accent;
    ctx.fillText(`L${currentLevel.number}/4  ${formatTime(timeRemaining)}`, ox + mw, oy + mh + 15);
  }

  // --- Main Loop ---
  function loop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const rawDt = (timestamp - lastTimestamp) / 1000;
    lastTimestamp = timestamp;
    const dt = Math.min(rawDt, 0.05); // clamp dt for stability after tab switch

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // --- Input & Event Listeners ---
  function mapMouseToCanvas(evt) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = VIEW_W / rect.width;
    const scaleY = VIEW_H / rect.height;
    mouse.x = (evt.clientX - rect.left) * scaleX;
    mouse.y = (evt.clientY - rect.top) * scaleY;
    mouse.active = true;
  }

  canvas.addEventListener("mousemove", mapMouseToCanvas);
  canvas.addEventListener("contextmenu", (evt) => {
    evt.preventDefault();
    toggleFlashlight();
  });

  window.addEventListener("keydown", (evt) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(evt.code)) {
      evt.preventDefault();
    }
    keysDown.add(evt.code);

    if (evt.repeat) return;

    if (evt.code === "KeyM") {
      const muted = audio.toggleMute();
      ui.audioIcon.textContent = muted ? "SFX OFF" : "SFX ON";
    } else if (evt.code === "KeyF") {
      triggerFlashAttack();
    } else if (evt.code === "KeyE") {
      tryInteract();
    } else if (evt.code === "Escape" || evt.code === "KeyP") {
      if (gameState === STATE.PLAYING) setState(STATE.PAUSED);
      else if (gameState === STATE.PAUSED) setState(STATE.PLAYING);
    } else if (evt.code === "Enter" && gameState === STATE.TITLE) {
      audio.init();
      resetGame(STATE.PLAYING);
    }
  });

  window.addEventListener("keyup", (evt) => {
    keysDown.delete(evt.code);
  });

  window.addEventListener("blur", () => {
    keysDown.clear();
  });

  // UI Buttons
  ui.startBtn.addEventListener("click", () => {
    audio.init();
    resetGame(STATE.PLAYING);
  });
  ui.resumeBtn.addEventListener("click", () => setState(STATE.PLAYING));
  ui.restartFromPauseBtn.addEventListener("click", () => {
    audio.init();
    resetGame(STATE.PLAYING);
  });
  ui.retryBtn.addEventListener("click", () => {
    audio.init();
    resetGame(STATE.PLAYING);
  });
  ui.playAgainBtn.addEventListener("click", () => {
    audio.init();
    resetGame(STATE.PLAYING, 0);
  });
  if (ui.nextLevelBtn) {
    ui.nextLevelBtn.addEventListener("click", () => {
      audio.init();
      resetGame(STATE.PLAYING, currentLevelIndex + 1);
    });
  }
  ui.pauseBtn.addEventListener("click", () => {
    if (gameState === STATE.PLAYING) setState(STATE.PAUSED);
    else if (gameState === STATE.PAUSED) setState(STATE.PLAYING);
  });
  ui.audioToggleBtn.addEventListener("click", () => {
    audio.init();
    const muted = audio.toggleMute();
    ui.audioIcon.textContent = muted ? "SFX OFF" : "SFX ON";
  });

  // Touch & Pointer Controls (supports touchscreens and mouse testing)
  document.querySelectorAll(".touch-dpad button[data-dir]").forEach((btn) => {
    const dir = btn.dataset.dir;
    const setDir = (on) => (evt) => {
      evt.preventDefault();
      touchState[dir] = on;
    };
    btn.addEventListener("pointerdown", setDir(true));
    btn.addEventListener("pointerup", setDir(false));
    btn.addEventListener("pointercancel", setDir(false));
    btn.addEventListener("pointerleave", setDir(false));
  });

  if (ui.touchLightBtn) {
    ui.touchLightBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      triggerFlashAttack();
    });
  }
  if (ui.touchInteractBtn) {
    ui.touchInteractBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      keysDown.add("KeyE");
      tryInteract();
    });
    const releaseSearch = () => keysDown.delete("KeyE");
    ui.touchInteractBtn.addEventListener("pointerup", releaseSearch);
    ui.touchInteractBtn.addEventListener("pointercancel", releaseSearch);
    ui.touchInteractBtn.addEventListener("pointerleave", releaseSearch);
  }
  if (ui.touchSprintBtn) {
    ui.touchSprintBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      touchState.sprint = true;
    });
    const releaseSprint = () => { touchState.sprint = false; };
    ui.touchSprintBtn.addEventListener("pointerup", releaseSprint);
    ui.touchSprintBtn.addEventListener("pointercancel", releaseSprint);
    ui.touchSprintBtn.addEventListener("pointerleave", releaseSprint);
  }

  // Character Selector Buttons
  document.querySelectorAll(".char-btn[data-char]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".char-btn[data-char]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      selectedCharacterKey = btn.dataset.char;
      player = initializeCharacter(selectedCharacterKey);
    });
  });

  // Boot the game in Title mode with the live haunted manor background
  resetGame(STATE.TITLE);
  requestAnimationFrame(loop);
})();
