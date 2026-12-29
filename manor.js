/* Haunted Manor tilemap, rooms, props, hiding spots, and spawn locations. */
(function (global) {
  "use strict";

  const TILE = 40;
  // 36 columns x 24 rows = 1440 x 960 world inside a 960 x 540 viewport
  // Legend:
  // '#' = Exterior/Interior Wall
  // '.' = Dark Hardwood Floor
  // 'c' = Crimson Carpet / Runner
  // 's' = Cold Stone Floor (Crypt / Kitchen / Conservatory)
  // 'G' = Locked Front Exit Gate
  // 'T' = Furniture obstacle (rendered distinctly by room metadata)
  const RAW_MAP = [
    "####################################",
    "#ssssssssss#cccccccccccc#..........#",
    "#s.s..s..s.#c..........c#..TT..TT..#",
    "#s........s#c..cccccc..c#..........#",
    "#s..TTTT...#c..c....c..c#..TT..TT..#",
    "#s..TTTT...#c..c....c..c#..........#",
    "#s........s.c..cccccc..c...TT..TT..#",
    "#ssssssssss#c..........c#..........#",
    "####...######....cc....######...####",
    "#..........#............#ssssssssss#",
    "#..TT..TT..#..TT....TT..#s........s#",
    "#..........#............#s..TTTT..s#",
    "#..........#..cccccccc..#s..TTTT..s#",
    "#..TT..TT..#..c......c..#s........s#",
    "#..........#..c......c..#ssssssssss#",
    "####...#####..c..cc..c..#####...####",
    "#..........#..c..cc..c..#..........#",
    "#..TT..TT..#..c..cc..c..#..TT..TT..#",
    "#..........#..c..cc..c..#..........#",
    "#...TTTT......c..cc..c......TTTT...#",
    "#..........#..c..cc..c..#..........#",
    "#..........#..c..cc..c..#..........#",
    "#..........#..c..cc..c..#..........#",
    "#################GG#################",
  ];

  const COLS = RAW_MAP[0].length;
  const ROWS = RAW_MAP.length;

  // Four distinct Haunted Manor level configurations
  const LEVELS = [
    {
      index: 0,
      number: 1,
      name: "THE GRAND FOYER",
      cluesRequired: 3,
      timeLimit: 180,
      ghostSpeed: { patrol: 64, investigate: 90, chase: 124 },
      ghostCount: 2,
      shadeStartsActive: false,
      obstacleCount: 2,
      theme: {
        accent: "#b978f0",
        fogColor: "rgba(12, 5, 22, 0.90)",
        carpetA: "#3f1720",
        carpetB: "#36131c",
        obstacleFill: "#3a241b",
        obstacleTrim: "#7a533c",
        hudBorder: "rgba(168, 102, 232, 0.48)",
      },
    },
    {
      index: 1,
      number: 2,
      name: "WHISPERING LIBRARY",
      cluesRequired: 4,
      timeLimit: 165,
      ghostSpeed: { patrol: 74, investigate: 104, chase: 142 },
      ghostCount: 3,
      shadeStartsActive: false,
      obstacleCount: 4,
      theme: {
        accent: "#6cb8e6",
        fogColor: "rgba(6, 14, 26, 0.91)",
        carpetA: "#1c2c42",
        carpetB: "#162438",
        obstacleFill: "#2a2018",
        obstacleTrim: "#68829e",
        hudBorder: "rgba(108, 184, 230, 0.48)",
      },
    },
    {
      index: 2,
      number: 3,
      name: "CURSED CONSERVATORY",
      cluesRequired: 5,
      timeLimit: 150,
      ghostSpeed: { patrol: 84, investigate: 118, chase: 158 },
      ghostCount: 4,
      shadeStartsActive: true,
      obstacleCount: 6,
      theme: {
        accent: "#5cc494",
        fogColor: "rgba(5, 18, 13, 0.92)",
        carpetA: "#163528",
        carpetB: "#122b20",
        obstacleFill: "#1c2e22",
        obstacleTrim: "#4d8a67",
        hudBorder: "rgba(92, 196, 148, 0.48)",
      },
    },
    {
      index: 3,
      number: 4,
      name: "THE FINAL NIGHTMARE",
      cluesRequired: 6,
      timeLimit: 135,
      ghostSpeed: { patrol: 94, investigate: 132, chase: 174 },
      ghostCount: 5,
      shadeStartsActive: true,
      obstacleCount: 8,
      theme: {
        accent: "#e34662",
        fogColor: "rgba(22, 4, 10, 0.94)",
        carpetA: "#4a121c",
        carpetB: "#3d0e17",
        obstacleFill: "#2e1217",
        obstacleTrim: "#a83649",
        hudBorder: "rgba(227, 70, 98, 0.56)",
      },
    },
  ];

  // Safe walkable tiles where extra level obstacles can be placed without blocking doors
  const OBSTACLE_CANDIDATES = [
    { col: 7, row: 3 },
    { col: 28, row: 3 },
    { col: 14, row: 6 },
    { col: 21, row: 6 },
    { col: 7, row: 12 },
    { col: 28, row: 12 },
    { col: 14, row: 19 },
    { col: 21, row: 19 },
    { col: 7, row: 21 },
    { col: 28, row: 21 },
  ];

  const ROOMS = [
    { name: "CONSERVATORY", x1: 1, y1: 1, x2: 10, y2: 7, floor: "stone" },
    { name: "GRAND HALL", x1: 12, y1: 1, x2: 23, y2: 7, floor: "wood" },
    { name: "THE LIBRARY", x1: 25, y1: 1, x2: 34, y2: 7, floor: "wood" },
    { name: "WEST PARLOR", x1: 1, y1: 9, x2: 10, y2: 14, floor: "wood" },
    { name: "ATRIUM", x1: 12, y1: 9, x2: 23, y2: 14, floor: "wood" },
    { name: "OLD KITCHEN", x1: 25, y1: 9, x2: 34, y2: 14, floor: "stone" },
    { name: "DINING HALL", x1: 1, y1: 16, x2: 10, y2: 22, floor: "wood" },
    { name: "GRAND FOYER", x1: 12, y1: 16, x2: 23, y2: 22, floor: "wood" },
    { name: "MASTER STUDY", x1: 25, y1: 16, x2: 34, y2: 22, floor: "wood" },
  ];

  // Decorative wall candelabras that cast warm flickering pools of light
  const CANDELABRAS = [
    { col: 15, row: 21 },
    { col: 20, row: 21 },
    { col: 15, row: 16 },
    { col: 20, row: 16 },
    { col: 14, row: 9 },
    { col: 21, row: 9 },
    { col: 15, row: 2 },
    { col: 20, row: 2 },
    { col: 2, row: 2 },
    { col: 9, row: 6 },
    { col: 26, row: 2 },
    { col: 33, row: 6 },
    { col: 2, row: 10 },
    { col: 9, row: 13 },
    { col: 26, row: 10 },
    { col: 33, row: 13 },
    { col: 2, row: 17 },
    { col: 9, row: 22 },
    { col: 26, row: 17 },
    { col: 33, row: 22 },
  ];

  // Wardrobes / alcoves where player can press E to hide from the Wraith
  const WARDROBES = [
    { col: 1, row: 11, label: "WARDROBE" },
    { col: 1, row: 19, label: "WARDROBE" },
    { col: 34, row: 19, label: "WARDROBE" },
    { col: 34, row: 3, label: "BOOK ALCOVE" },
    { col: 12, row: 4, label: "CURTAIN" },
    { col: 23, row: 4, label: "CURTAIN" },
    { col: 1, row: 4, label: "PLANTER" },
    { col: 34, row: 11, label: "PANTRY" },
  ];

  // Candidate spots for Brass Manor Keys / Clues (distributed across all wings)
  const KEY_CANDIDATES = [
    // Northwest / Conservatory
    [
      { col: 2, row: 3 },
      { col: 6, row: 6 },
      { col: 3, row: 7 },
    ],
    // Northeast / Library
    [
      { col: 33, row: 2 },
      { col: 29, row: 6 },
      { col: 32, row: 7 },
    ],
    // Mid-West / Parlor or Dining
    [
      { col: 2, row: 13 },
      { col: 2, row: 22 },
      { col: 8, row: 16 },
    ],
    // Mid-East / Kitchen or Study
    [
      { col: 33, row: 13 },
      { col: 33, row: 22 },
      { col: 27, row: 16 },
    ],
    // Grand Hall / Upper
    [
      { col: 18, row: 3 },
      { col: 17, row: 5 },
    ],
    // Atrium / Center
    [
      { col: 13, row: 13 },
      { col: 22, row: 13 },
    ],
  ];

  const BATTERY_SPOTS = [
    { col: 13, row: 18 },
    { col: 22, row: 18 },
    { col: 9, row: 10 },
    { col: 26, row: 10 },
    { col: 17, row: 11 },
    { col: 13, row: 3 },
    { col: 22, row: 3 },
    { col: 6, row: 21 },
    { col: 29, row: 21 },
  ];

  const MEDKIT_SPOTS = [
    { col: 4, row: 1 },
    { col: 31, row: 1 },
    { col: 18, row: 13 },
    { col: 5, row: 14 },
    { col: 30, row: 14 },
  ];

  // Patrol waypoints for the Wraith(s)
  const PATROL_POINTS = [
    { col: 17.5, row: 4 },
    { col: 29.5, row: 3 },
    { col: 29.5, row: 13.5 },
    { col: 29.5, row: 21 },
    { col: 17.5, row: 12 },
    { col: 5.5, row: 3.5 },
    { col: 5.5, row: 11.5 },
    { col: 5.5, row: 21 },
    { col: 17.5, row: 18 },
  ];

  function createManorData(levelIndex = 0) {
    const safeIndex = Math.max(0, Math.min(LEVELS.length - 1, levelIndex));
    const levelConfig = LEVELS[safeIndex];
    const tiles = RAW_MAP.map((row) => row.split(""));
    const explored = Array.from({ length: ROWS }, () => new Uint8Array(COLS));

    // Place level-specific obstacles onto the map
    const obstacles = [...OBSTACLE_CANDIDATES]
      .sort(() => Math.random() - 0.5)
      .slice(0, levelConfig.obstacleCount)
      .map((spot) => {
        tiles[spot.row][spot.col] = "O";
        return {
          col: spot.col,
          row: spot.row,
          x: spot.col * TILE,
          y: spot.row * TILE,
          w: TILE,
          h: TILE,
        };
      });

    // Deterministic decorative scuffs / cracks / cobwebs
    const decals = [];
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let r = 1; r < ROWS - 1; r++) {
      for (let c = 1; c < COLS - 1; c++) {
        const ch = tiles[r][c];
        if (ch === "." || ch === "s") {
          const p = rand();
          if (p < 0.08) {
            decals.push({
              x: c * TILE + rand() * TILE,
              y: r * TILE + rand() * TILE,
              type: p < 0.015 ? "blood" : p < 0.045 ? "crack" : "paper",
              angle: rand() * Math.PI * 2,
              scale: 0.7 + rand() * 0.6,
            });
          }
        }
      }
    }

    // Choose randomized clues/keys matching the current level requirement
    const clueTarget = levelConfig.cluesRequired;
    const shuffledGroups = [...KEY_CANDIDATES]
      .sort(() => Math.random() - 0.5)
      .slice(0, Math.min(clueTarget, KEY_CANDIDATES.length));
    const keys = shuffledGroups.map((group, idx) => {
      const pick = group[Math.floor(Math.random() * group.length)];
      return {
        id: idx + 1,
        x: (pick.col + 0.5) * TILE,
        y: (pick.row + 0.5) * TILE,
        collected: false,
        pulse: idx * 1.4,
      };
    });

    // Pick 4 batteries & 2 medkits
    const batteries = [...BATTERY_SPOTS]
      .sort(() => Math.random() - 0.5)
      .slice(0, 4)
      .map((spot) => ({
        x: (spot.col + 0.5) * TILE,
        y: (spot.row + 0.5) * TILE,
        collected: false,
      }));

    const medkits = [...MEDKIT_SPOTS]
      .sort(() => Math.random() - 0.5)
      .slice(0, 2)
      .map((spot) => ({
        x: (spot.col + 0.5) * TILE,
        y: (spot.row + 0.5) * TILE,
        collected: false,
      }));

    const candelabras = CANDELABRAS.map((c, idx) => ({
      x: (c.col + 0.5) * TILE,
      y: (c.row + 0.5) * TILE,
      phase: idx * 1.7 + Math.random() * 2,
    }));

    const wardrobes = WARDROBES.map((w) => ({
      x: (w.col + 0.5) * TILE,
      y: (w.row + 0.5) * TILE,
      col: w.col,
      row: w.row,
      label: w.label,
    }));

    const patrol = PATROL_POINTS.map((p) => ({ x: p.col * TILE, y: p.row * TILE }));

    // Moving horizontal & vertical obstacles scaled per level
    const movingTemplates = [
      { x: 15 * TILE, y: 18 * TILE, w: 34, h: 18, vx: 72, vy: 0, minX: 13 * TILE, maxX: 22 * TILE, minY: 18 * TILE, maxY: 18 * TILE },
      { x: 10 * TILE, y: 10 * TILE, w: 18, h: 34, vx: 0, vy: 68, minX: 10 * TILE, maxX: 10 * TILE, minY: 9 * TILE, maxY: 14 * TILE },
      { x: 15 * TILE, y: 6 * TILE, w: 34, h: 18, vx: 88, vy: 0, minX: 13 * TILE, maxX: 22 * TILE, minY: 6 * TILE, maxY: 6 * TILE },
      { x: 25 * TILE, y: 11 * TILE, w: 18, h: 34, vx: 0, vy: 82, minX: 25 * TILE, maxX: 25 * TILE, minY: 9 * TILE, maxY: 14 * TILE },
    ];
    const movingObstacles = movingTemplates
      .slice(0, Math.min(levelConfig.number, movingTemplates.length))
      .map((o) => ({ ...o }));

    return {
      tileSize: TILE,
      cols: COLS,
      rows: ROWS,
      width: COLS * TILE,
      height: ROWS * TILE,
      level: levelConfig,
      tiles,
      explored,
      rooms: ROOMS,
      obstacles,
      movingObstacles,
      decals,
      keys,
      batteries,
      medkits,
      candelabras,
      wardrobes,
      patrol,
      playerSpawn: { x: 18 * TILE, y: 21.5 * TILE },
      exitZone: {
        x: 17 * TILE,
        y: 23 * TILE,
        w: 2 * TILE,
        h: TILE,
        centerX: 18 * TILE,
        centerY: 23.1 * TILE,
      },
      wraithSpawns: [
        { x: 18 * TILE, y: 4.5 * TILE, isShade: false, style: "wraith" },
        { x: 5.5 * TILE, y: 3.5 * TILE, isShade: true, style: "shade" },
        { x: 29.5 * TILE, y: 3.5 * TILE, isShade: true, style: "banshee" },
        { x: 5.5 * TILE, y: 11.5 * TILE, isShade: true, style: "phantom" },
        { x: 29.5 * TILE, y: 13.5 * TILE, isShade: true, style: "banshee" },
      ],
    };
  }

  function getRoomAt(x, y) {
    const col = Math.floor(x / TILE);
    const row = Math.floor(y / TILE);
    for (let i = 0; i < ROOMS.length; i++) {
      const rm = ROOMS[i];
      if (col >= rm.x1 && col <= rm.x2 && row >= rm.y1 && row <= rm.y2) {
        return rm;
      }
    }
    return { name: "CORRIDOR", floor: "wood" };
  }

  global.ManorData = {
    TILE,
    COLS,
    ROWS,
    LEVELS,
    createManorData,
    getRoomAt,
  };
})(window);
