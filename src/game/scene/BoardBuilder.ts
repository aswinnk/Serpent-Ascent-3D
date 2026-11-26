import * as THREE from 'three';
import {
  BOARD_HALF,
  BOARD_LINKS,
  BOARD_SPAN,
  FRAME_WALL_HEIGHT,
  FRAME_WIDTH,
  TILE_GAP,
  TILE_HEIGHT,
  TILE_SIZE,
  TILE_TOP_Y,
  tileToWorldPos,
} from '../config/BoardConfig';
import {
  createContactShadowTexture,
  createSnakeScaleTexture,
  createTableFeltTexture,
  createTileTexture,
  createWalnutTexture,
} from '../materials/ProceduralTextures';
import { BoardLink } from '../types';

export interface BuiltLinkPath {
  link: BoardLink;
  curve: THREE.CatmullRomCurve3;
  group: THREE.Group;
  headGroup?: THREE.Group;
  tongueMesh?: THREE.Mesh;
  baseHeadY?: number;
  phaseOffset: number;
}

export interface BuiltBoardWorld {
  root: THREE.Group;
  tileMeshes: Map<number, THREE.Mesh>;
  linkPaths: Map<string, BuiltLinkPath>;
  activeTileRing: THREE.Mesh;
  previewTileRing: THREE.Mesh;
  contactShadowTex: THREE.CanvasTexture;
  updateAmbient: (elapsed: number, activePlayerTile: number, activeColorHex: number) => void;
  setPreviewTile: (tile: number | null, colorHex?: number) => void;
  flashTile: (tile: number, colorHex?: number) => void;
  flareSnake: (linkId: string) => void;
  dispose: () => void;
}

const _tmpPos = new THREE.Vector3();

/**
 * Procedurally constructs the entire luxury tabletop 3D world:
 * - Sunlit architectural gaming table with felt surround & brass inlay
 * - Beveled carved walnut board frame with 4 corner brass brackets
 * - 100 individually textured beveled stone tiles (1..100)
 * - 8 multi-part wooden & brushed-brass 3D ladders with rung geometry
 * - 8 multi-part sinuous 3D snakes with diamond-scale textures, sculpted heads, eyes & animated tongues
 */
export function buildBoardWorld(maxAnisotropy: number): BuiltBoardWorld {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const walnutTex = track(createWalnutTexture(maxAnisotropy));
  const feltTex = track(createTableFeltTexture(maxAnisotropy));
  const contactShadowTex = track(createContactShadowTexture());

  const walnutMat = track(
    new THREE.MeshStandardMaterial({
      map: walnutTex,
      roughness: 0.42,
      metalness: 0.08,
    }),
  );

  const darkWoodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x26170f,
      roughness: 0.58,
      metalness: 0.06,
    }),
  );

  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd9b45a,
      roughness: 0.22,
      metalness: 0.88,
    }),
  );

  const agedBrassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa6853c,
      roughness: 0.34,
      metalness: 0.78,
    }),
  );

  const feltMat = track(
    new THREE.MeshStandardMaterial({
      map: feltTex,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );

  // =========================================================
  // 1. ARCHITECTURAL TABLETOP & GROUND SURROUND (No void!)
  // =========================================================
  const tableGroup = new THREE.Group();
  root.add(tableGroup);

  // Extended sunlit studio floor plane far below table so horizon fog blends smoothly
  const floorGeo = track(new THREE.CircleGeometry(72, 48));
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1a1714,
      roughness: 0.94,
      metalness: 0.02,
    }),
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -2.25;
  floorMesh.receiveShadow = true;
  tableGroup.add(floorMesh);

  // Broad baize-felt gaming table slab
  const tableWidth = BOARD_SPAN + 9.2;
  const tableSlabGeo = track(new THREE.BoxGeometry(tableWidth, 0.72, tableWidth));
  const tableSlab = new THREE.Mesh(tableSlabGeo, feltMat);
  tableSlab.position.y = -0.38;
  tableSlab.receiveShadow = true;
  tableGroup.add(tableSlab);

  // Carved walnut table edge apron (4 composite bevel rails)
  const apronThick = 0.65;
  const apronHeight = 0.86;
  const halfTable = tableWidth / 2;
  const apronHGeo = track(new THREE.BoxGeometry(tableWidth + apronThick * 2, apronHeight, apronThick));
  const apronVGeo = track(new THREE.BoxGeometry(apronThick, apronHeight, tableWidth));

  const apronPositions: Array<[THREE.BufferGeometry, number, number]> = [
    [apronHGeo, 0, halfTable + apronThick / 2],
    [apronHGeo, 0, -halfTable - apronThick / 2],
    [apronVGeo, halfTable + apronThick / 2, 0],
    [apronVGeo, -halfTable - apronThick / 2, 0],
  ];
  for (const [geo, x, z] of apronPositions) {
    const rail = new THREE.Mesh(geo, walnutMat);
    rail.position.set(x, -0.36, z);
    rail.castShadow = true;
    rail.receiveShadow = true;
    tableGroup.add(rail);
  }

  // Tapered architectural pedestal plinth under the table
  const plinthGeo = track(new THREE.CylinderGeometry(8.2, 9.6, 1.5, 8));
  const plinth = new THREE.Mesh(plinthGeo, darkWoodMat);
  plinth.position.y = -1.5;
  plinth.rotation.y = Math.PI / 8;
  tableGroup.add(plinth);

  // Grounding contact shadow directly beneath board rim on table felt
  const boardShadowGeo = track(new THREE.PlaneGeometry(BOARD_SPAN + 3.2, BOARD_SPAN + 3.2));
  const boardShadowMat = track(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  const boardShadow = new THREE.Mesh(boardShadowGeo, boardShadowMat);
  boardShadow.rotation.x = -Math.PI / 2;
  boardShadow.position.y = -0.005;
  tableGroup.add(boardShadow);

  // =========================================================
  // 2. CARVED WALNUT BOARD FRAME & BRASS CORNER BRACKETS
  // =========================================================
  const frameGroup = new THREE.Group();
  root.add(frameGroup);

  // Recessed board foundation base
  const boardBaseGeo = track(new THREE.BoxGeometry(BOARD_SPAN + 0.16, TILE_HEIGHT, BOARD_SPAN + 0.16));
  const boardBase = new THREE.Mesh(boardBaseGeo, darkWoodMat);
  boardBase.position.y = TILE_HEIGHT / 2 - 0.02;
  boardBase.receiveShadow = true;
  frameGroup.add(boardBase);

  // 4 raised walnut rim walls (also act as the physical dice collision boundary!)
  const rimHGeo = track(
    new THREE.BoxGeometry(BOARD_SPAN + FRAME_WIDTH * 2, FRAME_WALL_HEIGHT, FRAME_WIDTH),
  );
  const rimVGeo = track(new THREE.BoxGeometry(FRAME_WIDTH, FRAME_WALL_HEIGHT, BOARD_SPAN));
  const rimY = FRAME_WALL_HEIGHT / 2;

  const rimSpecs: Array<[THREE.BufferGeometry, number, number]> = [
    [rimHGeo, 0, BOARD_HALF + FRAME_WIDTH / 2],
    [rimHGeo, 0, -BOARD_HALF - FRAME_WIDTH / 2],
    [rimVGeo, BOARD_HALF + FRAME_WIDTH / 2, 0],
    [rimVGeo, -BOARD_HALF - FRAME_WIDTH / 2, 0],
  ];
  for (const [geo, x, z] of rimSpecs) {
    const rim = new THREE.Mesh(geo, walnutMat);
    rim.position.set(x, rimY, z);
    rim.castShadow = true;
    rim.receiveShadow = true;
    frameGroup.add(rim);
  }

  // Recessed brushed-brass trim inlay strips along the rim top
  const inlayHGeo = track(new THREE.BoxGeometry(BOARD_SPAN + 0.24, 0.04, 0.08));
  const inlayVGeo = track(new THREE.BoxGeometry(0.08, 0.04, BOARD_SPAN + 0.24));
  const inlayY = FRAME_WALL_HEIGHT + 0.005;
  const inlaySpecs: Array<[THREE.BufferGeometry, number, number]> = [
    [inlayHGeo, 0, BOARD_HALF + 0.12],
    [inlayHGeo, 0, -BOARD_HALF - 0.12],
    [inlayVGeo, BOARD_HALF + 0.12, 0],
    [inlayVGeo, -BOARD_HALF - 0.12, 0],
  ];
  for (const [geo, x, z] of inlaySpecs) {
    const strip = new THREE.Mesh(geo, brassMat);
    strip.position.set(x, inlayY, z);
    frameGroup.add(strip);
  }

  // 4 sculpted brass corner brackets + studs
  const bracketGeo = track(new THREE.BoxGeometry(FRAME_WIDTH + 0.14, FRAME_WALL_HEIGHT + 0.06, FRAME_WIDTH + 0.14));
  const studGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 0.08, 16));
  const cornerDist = BOARD_HALF + FRAME_WIDTH / 2;
  const corners = [
    [-cornerDist, -cornerDist],
    [cornerDist, -cornerDist],
    [-cornerDist, cornerDist],
    [cornerDist, cornerDist],
  ];
  for (const [cx, cz] of corners) {
    const cornerBracket = new THREE.Mesh(bracketGeo, agedBrassMat);
    cornerBracket.position.set(cx, rimY + 0.01, cz);
    cornerBracket.castShadow = true;
    frameGroup.add(cornerBracket);

    const stud = new THREE.Mesh(studGeo, brassMat);
    stud.position.set(cx, FRAME_WALL_HEIGHT + 0.06, cz);
    frameGroup.add(stud);
  }

  // Staging tray plaque outside Tile 1 for off-board pawns
  const trayGeo = track(new THREE.BoxGeometry(2.6, 0.14, 0.92));
  const trayMesh = new THREE.Mesh(trayGeo, walnutMat);
  trayMesh.position.set(-BOARD_HALF + 0.58, 0.07, BOARD_HALF + 0.92);
  trayMesh.receiveShadow = true;
  trayMesh.castShadow = true;
  frameGroup.add(trayMesh);

  // =========================================================
  // 3. 100 BEVELED NUMBERED STONE TILES
  // =========================================================
  const tilesGroup = new THREE.Group();
  root.add(tilesGroup);

  const tileMeshes = new Map<number, THREE.Mesh>();
  const tileFlashes = new Map<number, { intensity: number; color: THREE.Color }>();
  const tileDim = TILE_SIZE - TILE_GAP;
  const tileGeo = track(new THREE.BoxGeometry(tileDim, TILE_HEIGHT, tileDim));
  const sideStoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8e7d65,
      roughness: 0.72,
      metalness: 0.04,
    }),
  );

  for (let n = 1; n <= 100; n++) {
    const topTex = track(createTileTexture(n, maxAnisotropy));
    const topMat = track(
      new THREE.MeshStandardMaterial({
        map: topTex,
        roughness: n === 100 ? 0.28 : 0.62,
        metalness: n === 100 ? 0.55 : 0.04,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
      }),
    );

    const mesh = new THREE.Mesh(tileGeo, [
      sideStoneMat,
      sideStoneMat,
      topMat, // +Y top face
      sideStoneMat,
      sideStoneMat,
      sideStoneMat,
    ]);
    tileToWorldPos(n, _tmpPos);
    mesh.position.set(_tmpPos.x, TILE_HEIGHT / 2, _tmpPos.z);
    mesh.receiveShadow = true;
    mesh.userData.tileNumber = n;
    tilesGroup.add(mesh);
    tileMeshes.set(n, mesh);
  }

  // Active player square highlight ring & landing preview ring (offset Y >= 0.02 to prevent Z-fighting)
  const ringGeo = track(new THREE.RingGeometry(0.56, 0.7, 36));
  ringGeo.rotateX(-Math.PI / 2);

  const activeRingMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf4c85b,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const activeTileRing = new THREE.Mesh(ringGeo, activeRingMat);
  activeTileRing.position.set(0, TILE_TOP_Y + 0.025, 0);
  activeTileRing.visible = false;
  root.add(activeTileRing);

  const previewRingMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x72e0a8,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const previewTileRing = new THREE.Mesh(ringGeo, previewRingMat);
  previewTileRing.position.set(0, TILE_TOP_Y + 0.03, 0);
  previewTileRing.visible = false;
  root.add(previewTileRing);

  // =========================================================
  // 4. 3D SCULPTED LADDERS & SINUOUS SNAKES
  // =========================================================
  const linksGroup = new THREE.Group();
  root.add(linksGroup);
  const linkPaths = new Map<string, BuiltLinkPath>();
  const snakeFlares = new Map<string, number>();

  const ladderWoodMats = [
    track(
      new THREE.MeshStandardMaterial({
        color: 0x9b6434,
        roughness: 0.48,
        metalness: 0.06,
      }),
    ),
    track(
      new THREE.MeshStandardMaterial({
        color: 0x7a4b24,
        roughness: 0.52,
        metalness: 0.08,
      }),
    ),
  ];

  const snakeScaleTextures = [0, 1, 2].map((i) => track(createSnakeScaleTexture(i, maxAnisotropy)));
  const snakeMats = snakeScaleTextures.map((tex) =>
    track(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.36,
        metalness: 0.14,
      }),
    ),
  );
  const snakeEyeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffd154,
      emissive: 0xffaa22,
      emissiveIntensity: 0.75,
      roughness: 0.15,
      metalness: 0.2,
    }),
  );
  const snakePupilMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0d0907,
      roughness: 0.2,
    }),
  );
  const tongueMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd93636,
      roughness: 0.35,
    }),
  );

  // Build Ladders
  BOARD_LINKS.filter((l) => l.type === 'ladder').forEach((link, idx) => {
    const start = tileToWorldPos(link.from, new THREE.Vector3());
    const end = tileToWorldPos(link.to, new THREE.Vector3());
    const spanVec = end.clone().sub(start);
    const totalLen = spanVec.length();
    const dir = spanVec.clone().normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();

    const archHeight = 0.42 + (idx % 3) * 0.12;
    const p0 = start.clone().add(new THREE.Vector3(0, 0.08, 0));
    const p1 = start.clone().lerp(end, 0.33).add(new THREE.Vector3(0, archHeight, 0));
    const p2 = start.clone().lerp(end, 0.67).add(new THREE.Vector3(0, archHeight * 1.05, 0));
    const p3 = end.clone().add(new THREE.Vector3(0, 0.08, 0));
    const spineCurve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);

    const ladderGroup = new THREE.Group();
    const railOffset = 0.24;
    const woodMat = ladderWoodMats[link.themeIndex % ladderWoodMats.length];

    // Twin sculpted side rails following the subtle arch
    for (const sign of [-1, 1]) {
      const railPoints = [p0, p1, p2, p3].map((pt) =>
        pt.clone().addScaledVector(side, sign * railOffset),
      );
      const railCurve = new THREE.CatmullRomCurve3(railPoints);
      const railGeo = track(new THREE.TubeGeometry(railCurve, 28, 0.052, 10, false));
      const railMesh = new THREE.Mesh(railGeo, woodMat);
      railMesh.castShadow = true;
      railMesh.receiveShadow = true;
      ladderGroup.add(railMesh);

      // Brass foot & top anchor caps grounded into tiles
      for (const anchor of [railPoints[0], railPoints[3]]) {
        const capGeo = track(new THREE.CylinderGeometry(0.072, 0.085, 0.12, 12));
        const capMesh = new THREE.Mesh(capGeo, brassMat);
        capMesh.position.set(anchor.x, TILE_TOP_Y + 0.06, anchor.z);
        capMesh.castShadow = true;
        ladderGroup.add(capMesh);
      }
    }

    // Evenly spaced mortised wooden rungs with brass collars
    const rungCount = Math.max(5, Math.floor(totalLen / 0.56));
    const rungGeo = track(new THREE.CylinderGeometry(0.036, 0.036, railOffset * 2 + 0.04, 10));
    const collarGeo = track(new THREE.CylinderGeometry(0.058, 0.058, 0.045, 10));
    const upVec = new THREE.Vector3(0, 1, 0);
    const rungQuat = new THREE.Quaternion().setFromUnitVectors(upVec, side);

    for (let r = 1; r < rungCount; r++) {
      const t = r / rungCount;
      const center = spineCurve.getPoint(t);
      const rung = new THREE.Mesh(rungGeo, woodMat);
      rung.position.copy(center);
      rung.quaternion.copy(rungQuat);
      rung.castShadow = true;
      ladderGroup.add(rung);

      for (const sign of [-1, 1]) {
        const collar = new THREE.Mesh(collarGeo, brassMat);
        collar.position.copy(center).addScaledVector(side, sign * railOffset);
        collar.quaternion.copy(rungQuat);
        ladderGroup.add(collar);
      }
    }

    linksGroup.add(ladderGroup);
    linkPaths.set(link.id, {
      link,
      curve: spineCurve,
      group: ladderGroup,
      phaseOffset: idx * 0.9,
    });
  });

  // Build Sinuous Multi-Part Snakes
  BOARD_LINKS.filter((l) => l.type === 'snake').forEach((link, idx) => {
    const start = tileToWorldPos(link.from, new THREE.Vector3());
    const end = tileToWorldPos(link.to, new THREE.Vector3());
    const span = end.clone().sub(start);
    const len = span.length();
    const dir = span.clone().normalize();
    const perp = new THREE.Vector3(-dir.z, 0, dir.x).normalize();

    const waveAmp = Math.min(1.05, 0.55 + len * 0.075);
    const waveFreq = len > 6.5 ? 2.0 : 1.5;
    const sampleCount = 10;
    const ctrlPts: THREE.Vector3[] = [];

    for (let i = 0; i <= sampleCount; i++) {
      const t = i / sampleCount;
      const pt = start.clone().lerp(end, t);
      const envelope = Math.sin(t * Math.PI);
      const lateral = Math.sin(t * Math.PI * 2 * waveFreq + idx * 1.1) * waveAmp * envelope;
      const elevation = 0.2 + 0.34 * envelope + (i === 0 ? 0.14 : 0);
      pt.addScaledVector(perp, lateral);
      pt.y = TILE_TOP_Y + elevation;
      ctrlPts.push(pt);
    }

    const curve = new THREE.CatmullRomCurve3(ctrlPts);
    const snakeGroup = new THREE.Group();
    const bodyMat = snakeMats[link.themeIndex % snakeMats.length];

    // Tapered organic snake body geometry (modulating radial cross-section along spine)
    const tubularSegs = 56;
    const radialSegs = 12;
    const tubeGeo = track(new THREE.TubeGeometry(curve, tubularSegs, 0.17, radialSegs, false));
    const posAttr = tubeGeo.attributes.position;
    const ringVerts = radialSegs + 1;
    const centerPt = new THREE.Vector3();
    const vertPt = new THREE.Vector3();

    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      curve.getPointAt(t, centerPt);
      // Thicker behind head, smoothly tapering to pointed tail tip
      let radiusScale = 1.0;
      if (t < 0.08) {
        radiusScale = 0.85 + (t / 0.08) * 0.25;
      } else {
        radiusScale = Math.max(0.14, 1.1 - Math.pow((t - 0.08) / 0.92, 1.35) * 0.96);
      }
      for (let j = 0; j < ringVerts; j++) {
        const vIdx = i * ringVerts + j;
        vertPt.fromBufferAttribute(posAttr, vIdx);
        vertPt.sub(centerPt).multiplyScalar(radiusScale).add(centerPt);
        posAttr.setXYZ(vIdx, vertPt.x, vertPt.y, vertPt.z);
      }
    }
    posAttr.needsUpdate = true;
    tubeGeo.computeVertexNormals();

    const bodyMesh = new THREE.Mesh(tubeGeo, bodyMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    snakeGroup.add(bodyMesh);

    // Sculpted 7-part Serpent Head positioned at ctrlPts[0] facing slightly outward
    const headGroup = new THREE.Group();
    headGroup.position.copy(ctrlPts[0]);
    const headForward = ctrlPts[0].clone().sub(ctrlPts[1]).normalize();
    headForward.y = 0.05;
    headForward.normalize();
    headGroup.lookAt(ctrlPts[0].clone().add(headForward));

    // 1. Cranium
    const craniumGeo = track(new THREE.SphereGeometry(0.24, 16, 14));
    craniumGeo.scale(1.12, 0.72, 1.38);
    const cranium = new THREE.Mesh(craniumGeo, bodyMat);
    cranium.position.set(0, 0.02, 0.06);
    cranium.castShadow = true;
    headGroup.add(cranium);

    // 2. Snout ridge
    const snoutGeo = track(new THREE.ConeGeometry(0.17, 0.34, 12));
    snoutGeo.rotateX(Math.PI / 2);
    snoutGeo.scale(1.1, 0.56, 1.0);
    const snout = new THREE.Mesh(snoutGeo, bodyMat);
    snout.position.set(0, -0.01, 0.29);
    snout.castShadow = true;
    headGroup.add(snout);

    // 3. Brass royal brow crest
    const crestGeo = track(new THREE.BoxGeometry(0.08, 0.06, 0.24));
    const crest = new THREE.Mesh(crestGeo, brassMat);
    crest.position.set(0, 0.14, 0.04);
    headGroup.add(crest);

    // 4 & 5. Golden glowing eyes + vertical slit pupils
    const eyeGeo = track(new THREE.SphereGeometry(0.055, 12, 10));
    const pupilGeo = track(new THREE.BoxGeometry(0.018, 0.07, 0.035));
    for (const sideSign of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, snakeEyeMat);
      eye.position.set(sideSign * 0.14, 0.09, 0.15);
      headGroup.add(eye);

      const pupil = new THREE.Mesh(pupilGeo, snakePupilMat);
      pupil.position.set(sideSign * 0.155, 0.09, 0.19);
      headGroup.add(pupil);
    }

    // 6. Forked animated crimson tongue
    const tongueGeo = track(new THREE.BoxGeometry(0.028, 0.014, 0.26));
    const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
    tongueMesh.position.set(0, -0.04, 0.44);
    headGroup.add(tongueMesh);

    // 7. Brass collar band behind head
    const neckRingGeo = track(new THREE.TorusGeometry(0.155, 0.028, 8, 18));
    const neckRing = new THREE.Mesh(neckRingGeo, brassMat);
    neckRing.position.set(0, 0, -0.14);
    headGroup.add(neckRing);

    snakeGroup.add(headGroup);
    linksGroup.add(snakeGroup);

    linkPaths.set(link.id, {
      link,
      curve,
      group: snakeGroup,
      headGroup,
      tongueMesh,
      baseHeadY: ctrlPts[0].y,
      phaseOffset: idx * 1.35,
    });
  });

  // =========================================================
  // RUNTIME UPDATES & INTERACTIVE FEEDBACK
  // =========================================================
  const flashTile = (tile: number, colorHex = 0xf4c85b) => {
    if (tile < 1 || tile > 100) return;
    tileFlashes.set(tile, { intensity: 0.72, color: new THREE.Color(colorHex) });
  };

  const setPreviewTile = (tile: number | null, colorHex = 0x72e0a8) => {
    if (!tile || tile < 1 || tile > 100) {
      previewTileRing.visible = false;
      return;
    }
    tileToWorldPos(tile, _tmpPos);
    previewTileRing.position.set(_tmpPos.x, TILE_TOP_Y + 0.03, _tmpPos.z);
    previewRingMat.color.setHex(colorHex);
    previewTileRing.visible = true;
  };

  const flareSnake = (linkId: string) => {
    snakeFlares.set(linkId, 1.0);
  };

  const updateAmbient = (elapsed: number, activePlayerTile: number, activeColorHex: number) => {
    // Active tile ring subtle breathing scale
    if (activePlayerTile >= 1 && activePlayerTile <= 100) {
      tileToWorldPos(activePlayerTile, _tmpPos);
      activeTileRing.position.set(_tmpPos.x, TILE_TOP_Y + 0.025, _tmpPos.z);
      activeRingMat.color.setHex(activeColorHex);
      const s = 1 + Math.sin(elapsed * 3.4) * 0.04;
      activeTileRing.scale.set(s, 1, s);
      activeTileRing.visible = true;
    } else {
      activeTileRing.visible = false;
    }

    // Decay tile landing emissive flashes
    tileFlashes.forEach((flash, tileNum) => {
      const mesh = tileMeshes.get(tileNum);
      if (!mesh) return;
      const mats = mesh.material as THREE.MeshStandardMaterial[];
      const topMat = mats[2];
      flash.intensity = Math.max(0, flash.intensity - 0.028);
      if (flash.intensity <= 0.005) {
        topMat.emissive.setHex(0x000000);
        topMat.emissiveIntensity = 0;
        tileFlashes.delete(tileNum);
      } else {
        topMat.emissive.copy(flash.color);
        topMat.emissiveIntensity = flash.intensity;
      }
    });

    // Subtle organic idle animation on serpent heads & flickering tongues
    linkPaths.forEach((entry) => {
      if (!entry.headGroup || entry.baseHeadY === undefined) return;
      const flare = snakeFlares.get(entry.link.id) ?? 0;
      if (flare > 0) {
        const nextFlare = Math.max(0, flare - 0.02);
        if (nextFlare <= 0.005) snakeFlares.delete(entry.link.id);
        else snakeFlares.set(entry.link.id, nextFlare);
      }
      const bob = Math.sin(elapsed * 2.1 + entry.phaseOffset) * 0.032 + flare * 0.14;
      entry.headGroup.position.y = entry.baseHeadY + bob;
      entry.headGroup.scale.setScalar(1 + flare * 0.16);
      if (entry.tongueMesh) {
        const flick = Math.max(0, Math.sin(elapsed * 3.2 + entry.phaseOffset * 2.3));
        const tongueScaleZ = flick > 0.78 || flare > 0.2 ? 0.55 + (flick - 0.78) * 3.2 + flare * 0.6 : 0.08;
        entry.tongueMesh.scale.set(1, 1, Math.min(1.5, tongueScaleZ));
      }
    });
  };

  const dispose = () => {
    disposables.forEach((d) => d.dispose());
  };

  return {
    root,
    tileMeshes,
    linkPaths,
    activeTileRing,
    previewTileRing,
    contactShadowTex,
    updateAmbient,
    setPreviewTile,
    flashTile,
    flareSnake,
    dispose,
  };
}
