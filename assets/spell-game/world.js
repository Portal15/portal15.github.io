import * as THREE from './vendor/three.module.min.js';

export const START = { x: 0, z: 2, yaw: 0, pitch: -0.024 };
export const MOVE_LIMIT = 5;

const WORLD_MIN = -32;
const WORLD_MAX = 32;
const heightGrid = new Uint8Array((WORLD_MAX - WORLD_MIN) ** 2);
const sunColor = new THREE.Color('#fff2d7');

function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function hill(x, z, centerX, centerZ, width, depth, peak) {
  return Math.max(0, 1 - Math.hypot((x - centerX) / width, (z - centerZ) / depth)) * peak;
}

for (let z = WORLD_MIN; z < WORLD_MAX; z++) {
  for (let x = WORLD_MIN; x < WORLD_MAX; x++) {
    // Keep blocks touching the walkable clearing at ground level.
    const fromStart = Math.max(Math.abs(x + 0.5 - START.x), Math.abs(z + 0.5 - START.z));
    if (fromStart <= MOVE_LIMIT + 0.5) continue;
    const mounds = Math.max(
      hill(x, z, 15, -11, 16, 19, 5.4),
      hill(x, z, -13, -15, 15, 13, 3.6),
      hill(x, z, 18, 13, 15, 19, 4.5),
      hill(x, z, -16, 11, 16, 17, 4.2),
      hill(x, z, 5, -26, 18, 13, 3.3),
      hill(x, z, 2, 20, 15, 13, 3.7)
    );
    heightGrid[(z - WORLD_MIN) * (WORLD_MAX - WORLD_MIN) + x - WORLD_MIN] = Math.floor(mounds);
  }
}

export function terrainHeight(x, z) {
  x = Math.floor(x);
  z = Math.floor(z);
  if (x < WORLD_MIN || x >= WORLD_MAX || z < WORLD_MIN || z >= WORLD_MAX) return -1;
  return heightGrid[(z - WORLD_MIN) * (WORLD_MAX - WORLD_MIN) + x - WORLD_MIN];
}

function texture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const image = new THREE.CanvasTexture(canvas);
  image.colorSpace = THREE.SRGBColorSpace;
  image.magFilter = THREE.NearestFilter;
  image.minFilter = THREE.NearestMipmapLinearFilter;
  image.anisotropy = 4;
  return image;
}

function paletteTexture(kind) {
  const palettes = {
    turf: ['#6a8838', '#638032', '#739342', '#7d9b45', '#567331', '#77953d'],
    dirt: ['#795632', '#855e3b', '#956f47', '#67472e', '#745034', '#896449'],
    bark: ['#6f4d2f', '#92663b', '#4c321d', '#835a32', '#a27446', '#604124'],
    wood: ['#b58b52', '#a47a46', '#9a7139', '#c29b60', '#8c6235', '#ac834c'],
    foliage: ['#3b732e', '#468239', '#55903d', '#356627', '#5b9044', '#2e5c27']
  };
  const random = randomStream({ turf: 187, dirt: 268, edge: 379, bark: 482, wood: 590, foliage: 679 }[kind]);
  return texture(16, 16, (ctx) => {
    const grains = Array.from({ length: 16 }, () => Math.floor(random() * 6));
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const noise = random();
        let color = palettes[kind === 'edge' ? 'dirt' : kind][Math.floor(noise * 6)];
        if (kind === 'edge' && y <= 2 + Math.floor(grains[x] / 2)) {
          color = palettes.turf[Math.floor(noise * 6)];
        }
        if (kind === 'bark' && noise < 0.77) color = palettes.bark[grains[x]];
        if (kind === 'wood') {
          const ring = Math.floor(Math.max(Math.abs(x - 8), Math.abs(y - 8)) / 2);
          color = noise < 0.87 ? palettes.wood[ring] : color;
        }
        if (kind === 'foliage' && noise < 0.08) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

function addQuad(buffers, vertices, normal, shade) {
  const index = buffers.position.length / 3;
  for (const vertex of vertices) {
    buffers.position.push(...vertex);
    buffers.normal.push(...normal);
    buffers.color.push(shade, shade, shade);
  }
  buffers.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
  buffers.index.push(index, index + 1, index + 2, index, index + 2, index + 3);
}

function addTerrain(scene) {
  const tiles = Object.fromEntries(['turf', 'edge', 'dirt'].map((kind) => [
    kind, { position: [], normal: [], uv: [], color: [], index: [] }
  ]));
  const random = randomStream(8034);
  for (let z = WORLD_MIN; z < WORLD_MAX; z++) {
    for (let x = WORLD_MIN; x < WORLD_MAX; x++) {
      const y = terrainHeight(x, z);
      const dx = x + 1;
      const dz = z + 1;
      const shade = 0.87 + random() * 0.13;
      addQuad(tiles.turf, [[x, y, dz], [dx, y, dz], [dx, y, z], [x, y, z]], [0, 1, 0], shade);

      for (let b = terrainHeight(x - 1, z); b < y; b++) {
        const target = b === y - 1 ? tiles.edge : tiles.dirt;
        addQuad(target, [[x, b, z], [x, b, dz], [x, b + 1, dz], [x, b + 1, z]], [-1, 0, 0], shade);
      }
      for (let b = terrainHeight(x + 1, z); b < y; b++) {
        const target = b === y - 1 ? tiles.edge : tiles.dirt;
        addQuad(target, [[dx, b, dz], [dx, b, z], [dx, b + 1, z], [dx, b + 1, dz]], [1, 0, 0], shade);
      }
      for (let b = terrainHeight(x, z - 1); b < y; b++) {
        const target = b === y - 1 ? tiles.edge : tiles.dirt;
        addQuad(target, [[dx, b, z], [x, b, z], [x, b + 1, z], [dx, b + 1, z]], [0, 0, -1], shade);
      }
      for (let b = terrainHeight(x, z + 1); b < y; b++) {
        const target = b === y - 1 ? tiles.edge : tiles.dirt;
        addQuad(target, [[x, b, dz], [dx, b, dz], [dx, b + 1, dz], [x, b + 1, dz]], [0, 0, 1], shade);
      }
    }
  }

  for (const [kind, tile] of Object.entries(tiles)) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(tile.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(tile.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(tile.uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(tile.color, 3));
    geometry.setIndex(tile.index);
    scene.add(new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({
      map: paletteTexture(kind), vertexColors: true
    })));
  }
}

function addSky(scene) {
  scene.fog = new THREE.Fog('#b8d4db', 23, 51);
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(92, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        horizon: { value: new THREE.Color('#c4dde9') },
        zenith: { value: new THREE.Color('#709be5') }
      },
      vertexShader: `
        varying float height;
        void main() {
          height = normalize(position).y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 horizon;
        uniform vec3 zenith;
        varying float height;
        void main() {
          gl_FragColor = vec4(mix(horizon, zenith, smoothstep(-0.16, 0.68, height)), 1.0);
          #include <colorspace_fragment>
        }
      `
    })
  );
  sky.renderOrder = -1;
  scene.add(sky);

  const cloudGeometry = new THREE.BoxGeometry();
  const top = new THREE.MeshBasicMaterial({ color: '#f4f8fc' });
  const side = new THREE.MeshBasicMaterial({ color: '#e6effa' });
  const bottom = new THREE.MeshBasicMaterial({ color: '#cbdcf3' });
  const cloudMaterial = [side, side, top, bottom, side, side];
  const clouds = [
    [-16, 10.8, -30, 9, 4.5], [4, 8.6, -34, 6, 3], [21, 11.3, -30, 12, 4.2],
    [-4.5, 10.5, -20, 5.5, 3.2], [-26, 11.1, -8, 6.5, 3], [25, 10, -7, 8, 5],
    [-16, 11, 16, 10, 4.2], [12, 9.8, 24, 8, 3], [28, 11.5, 13, 8, 3.7]
  ];
  for (const [x, y, z, width, depth] of clouds) {
    for (const [ox, oz, w, d] of [[0, 0, 1, 0.65], [0.08, -0.37, 0.58, 0.27], [-0.16, 0.4, 0.44, 0.24]]) {
      const cloud = new THREE.Mesh(cloudGeometry, cloudMaterial);
      cloud.position.set(x + ox * width, y, z + oz * depth);
      cloud.scale.set(w * width, 0.28, d * depth);
      scene.add(cloud);
    }
  }
}

function instances(scene, geometry, material, blocks) {
  const mesh = new THREE.InstancedMesh(geometry, material, blocks.length);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (const [i, [x, y, z, width, height, depth, shade, rotation = 0]] of blocks.entries()) {
    dummy.position.set(x, y, z);
    dummy.scale.set(width, height, depth);
    dummy.rotation.y = rotation;
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, tint.setRGB(shade, shade, shade));
  }
  scene.add(mesh);
  return mesh;
}

function shadowTexture() {
  return texture(16, 16, (ctx) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const r = Math.hypot((x - 7.5) / 7.6, (y - 7.5) / 7.6);
        if (r >= 1) continue;
        ctx.fillStyle = r < 0.72 ? '#18271db8' : '#18271d65';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

function addTrees(scene, shade) {
  const random = randomStream(10604);
  const logs = [];
  const leaves = [];
  const box = new THREE.BoxGeometry();
  const bark = new THREE.MeshLambertMaterial({ map: paletteTexture('bark') });
  const wood = new THREE.MeshLambertMaterial({ map: paletteTexture('wood') });
  const trees = [[-4.5, -4.3, 4.2], [5.4, -8.7, 3.5], [-5.5, -10.5, 3.4], [-2.2, -13.4, 3.6], [1.7, -14.8, 3.2], [7.5, -3.9, 3.85]];
  for (let z = -27; z < 31; z += 4.2) {
    for (let x = -29; x < 31; x += 4.1) {
      const tx = x + random() * 2.1;
      const tz = z + random() * 2.1;
      if ((tx / 9) ** 2 + ((tz + 2) / 14) ** 2 < 1.4 || random() < 0.33) continue;
      trees.push([tx, tz, 2.7 + random() * 1.55]);
    }
  }

  for (const [x, z, height] of trees) {
    const y = terrainHeight(x, z);
    const tint = 0.72 + random() * 0.28;
    const trunk = 0.65 + random() * 0.24;
    const segments = Math.ceil(height);
    for (let i = 0; i < segments; i++) {
      const block = height / segments;
      logs.push([x, y + block * (i + 0.5), z, trunk, block, trunk, tint]);
    }
    const leaf = 0.75 + random() * 0.2;
    for (let layer = 0; layer < 4; layer++) {
      const radius = layer < 2 ? 2 : 1;
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) + Math.abs(dz) === 2 * radius && random() < 0.63) continue;
          leaves.push([
            x + dx * leaf,
            y + height + (layer - 1.45) * leaf,
            z + dz * leaf,
            leaf, leaf, leaf,
            tint * (0.79 + 0.19 * random()) * (0.85 + layer * 0.05)
          ]);
        }
      }
    }

    if (Math.hypot(x, z) < 14) {
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 2.3), shade);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(x + 0.5, y + 0.012, z + 0.25);
      scene.add(shadow);
    }
  }

  instances(scene, box, [bark, bark, wood, wood, bark, bark], logs);
  instances(scene, box, new THREE.MeshLambertMaterial({
    map: paletteTexture('foliage'), alphaTest: 0.55
  }), leaves);
}

function vegetationTexture(flower) {
  const colors = ['#63843b', '#719443', '#829e47', '#abc164', '#547332'];
  return texture(16, 16, (ctx) => {
    const random = randomStream(flower ? 402 : 501);
    const blades = flower ? [[7, 4, 0]] : [[3, 5, -1], [6, 7, 0], [9, 3, 0], [12, 7, 1], [14, 10, 1], [4, 11, -1]];
    for (const [x, tip, lean] of blades) {
      for (let row = tip; row < 16; row++) {
        ctx.fillStyle = colors[Math.floor(random() * colors.length)];
        ctx.fillRect(x + lean * Math.ceil((15 - row) / 5), row, row > tip + 2 ? 2 : 1, 1);
      }
    }
    if (flower) {
      ctx.fillStyle = '#f5f0ca';
      ctx.fillRect(5, 3, 6, 3);
      ctx.fillRect(7, 1, 2, 7);
      ctx.fillStyle = '#dbab52';
      ctx.fillRect(7, 3, 2, 3);
    }
  });
}

function addVegetation(scene) {
  const random = randomStream(52735);
  const tufts = [];
  const flowers = [];
  for (let z = -23; z <= 24; z++) {
    for (let x = -23; x <= 24; x++) {
      const tx = x + 0.16 + random() * 0.68;
      const tz = z + 0.16 + random() * 0.68;
      const core = (tx / 3.95) ** 2 + ((tz + 0.5) / 6.8) ** 2;
      const scatter = 0.29 + 0.17 * Math.sin(x * 1.4 + z * 0.55);
      if (random() > (core < 1 ? 0.035 : scatter)) continue;
      const flower = core > 1 && random() < 0.075;
      const height = (core < 1 ? 0.18 : 0.26) + random() * 0.33;
      const base = terrainHeight(tx, tz);
      const tint = 0.81 + random() * 0.19;
      const spin = random() * Math.PI;
      const vegetation = flower ? flowers : tufts;
      vegetation.push([tx, base + height * 0.5, tz, height * 1.23, height, 1, tint, spin]);
      vegetation.push([tx, base + height * 0.5, tz, height * 1.23, height, 1, tint, spin + Math.PI / 2]);
    }
  }
  const plane = new THREE.PlaneGeometry();
  for (const [flower, plants] of [[false, tufts], [true, flowers]]) {
    instances(scene, plane, new THREE.MeshLambertMaterial({
      map: vegetationTexture(flower), side: THREE.DoubleSide, alphaTest: 0.52
    }), plants);
  }
}

const unitCube = new THREE.BoxGeometry();
const materials = new Map();

function material(color) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshLambertMaterial({ color }));
  return materials.get(color);
}

function cube(parent, color, x, y, z, width, height, depth) {
  const block = new THREE.Mesh(unitCube, typeof color === 'string' ? material(color) : color);
  block.position.set(x, y, z);
  block.scale.set(width, height, depth);
  parent.add(block);
  return block;
}

function headTexture() {
  return texture(16, 16, (ctx) => {
    const rows = [
      'hhmmmmmmmmmhhhhh',
      'hmmmmmmmmmmmmhhh',
      'hmmdddddddddmmhh',
      'hmmddssssdddmhhh',
      'hmdsssssdsdddmhh',
      'hmdsssssdsdddmhh',
      'hmdswsdsddwsdmhh',
      'hmdspwssdspsdmhh',
      'hmdsssllssssdmhh',
      'hmdssssssssdmmhh',
      'hhmdssbbsddmmhhh',
      'hhhmmmddmmmmhhhh',
      'hhhmmmmmmmmhhhhh',
      'hhhhmmmhhhhhhhhh',
      'hhhhhhhhhhhhhhhh',
      'hhhhhhhhhhhhhhhh'
    ];
    const palette = {
      h: '#3c2345', m: '#50314f', d: '#34252d', s: '#dfad87',
      l: '#eac09f', w: '#f7e2cb', p: '#362a39', b: '#ac7b68'
    };
    drawPixels(ctx, rows, palette);
  });
}

function targetModel(scene) {
  const target = new THREE.Group();
  cube(target, '#3d2a42', 0, 1.08, 0, 0.53, 0.65, 0.33);
  cube(target, '#593856', 0, 1.08, 0.177, 0.38, 0.54, 0.043);
  cube(target, '#472e4b', 0, 0.812, 0.01, 0.58, 0.21, 0.37);
  cube(target, '#77516d', -0.14, 1.06, 0.202, 0.047, 0.39, 0.015);
  cube(target, '#6b4965', 0.15, 1.06, 0.202, 0.047, 0.39, 0.015);
  cube(target, '#282533', 0, 0.9, 0.211, 0.42, 0.052, 0.024);
  cube(target, '#c89861', 0, 0.9, 0.230, 0.085, 0.067, 0.026);
  cube(target, '#37243b', 0, 1.36, 0.02, 0.48, 0.15, 0.37);
  cube(target, '#432849', 0, 1.65, 0.007, 0.55, 0.52, 0.48);
  cube(target, '#523252', 0, 1.842, -0.014, 0.567, 0.119, 0.52);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(0.55, 0.51),
    new THREE.MeshLambertMaterial({ map: headTexture() })
  );
  face.position.set(0, 1.643, 0.252);
  target.add(face);
  for (const sign of [-1, 1]) {
    cube(target, '#4d3151', sign * 0.353, 1.101, 0.003, 0.182, 0.54, 0.25);
    cube(target, '#392940', sign * 0.353, 0.866, 0.007, 0.185, 0.065, 0.257);
    cube(target, '#d3a17d', sign * 0.353, 0.793, 0.011, 0.162, 0.101, 0.204);
    cube(target, '#303038', sign * 0.131, 0.40, 0.01, 0.249, 0.59, 0.27);
    cube(target, '#3d3944', sign * 0.131, 0.405, 0.145, 0.163, 0.39, 0.025);
    cube(target, '#231f28', sign * 0.131, 0.102, 0.041, 0.255, 0.204, 0.322);
    cube(target, '#3a3442', sign * 0.131, 0.105, 0.208, 0.189, 0.079, 0.02);
  }
  scene.add(target);
  return target;
}

function wandModel(camera) {
  const arm = new THREE.Group();
  cube(arm, '#2e2439', 0.02, -0.12, 0.008, 0.238, 0.42, 0.23);
  cube(arm, '#594364', 0.02, 0.015, 0.006, 0.247, 0.093, 0.238);
  cube(arm, '#d5a079', 0.017, 0.122, 0.01, 0.219, 0.167, 0.213);
  cube(arm, '#ecc298', -0.045, 0.15, 0.105, 0.09, 0.089, 0.026);

  const wand = new THREE.Group();
  wand.position.set(-0.025, 0.14, -0.036);
  wand.rotation.z = -0.20;
  wand.rotation.x = -0.13;
  cube(wand, '#5e3a22', 0, 0.031, 0, 0.092, 0.23, 0.082);
  cube(wand, '#89592e', -0.01, 0.041, 0.041, 0.039, 0.18, 0.022);
  cube(wand, '#4b301f', 0.012, 0.137, 0.001, 0.104, 0.043, 0.099);
  cube(wand, '#9c6c3c', 0.011, 0.175, 0.002, 0.085, 0.03, 0.08);
  cube(wand, '#754626', 0.015, 0.315, -0.003, 0.06, 0.27, 0.064);
  cube(wand, '#b2824f', 0, 0.316, 0.029, 0.023, 0.25, 0.012);
  cube(wand, '#85542c', 0.02, 0.493, -0.004, 0.043, 0.097, 0.047);
  cube(wand, '#aa7746', 0.021, 0.553, -0.003, 0.031, 0.036, 0.031);
  arm.add(wand);
  camera.add(arm);
  return arm;
}

const SWORD = [
  '      DD',
  '     DHD',
  '    DHHM',
  '   DHHL ',
  '  DHHL  ',
  ' DHHL   ',
  'DHHL    ',
  'DHL     ',
  'DL D    ',
  'M DTD   ',
  'MDTD    ',
  'DTD     ',
  'DBD     ',
  'DB      ',
  'DD      '
];
const SWORD_COLORS = {
  D: '#165760', H: '#bafdf1', L: '#38cfc2', M: '#219799', T: '#46beb4', B: '#916138'
};

function swordModel(scene) {
  const sword = new THREE.Group();
  const model = new THREE.Group();
  const edge = '#165760';
  cube(model, edge, 0, 0.16, 0, 0.225, 0.63, 0.074);
  cube(model, edge, 0, 0.48, 0, 0.148, 0.106, 0.072);
  cube(model, '#57d4cc', 0, 0.51, 0, 0.082, 0.078, 0.070);
  cube(model, '#42bbaf', 0, 0.176, 0.037, 0.145, 0.56, 0.026);
  cube(model, '#bffdef', -0.041, 0.199, 0.054, 0.058, 0.49, 0.018);
  cube(model, '#78ebdf', -0.044, 0.465, 0.036, 0.047, 0.061, 0.047);
  cube(model, '#23919a', 0.05, 0.151, 0.051, 0.048, 0.53, 0.018);
  cube(model, edge, 0, -0.156, 0, 0.355, 0.081, 0.099);
  for (const sign of [-1, 1]) {
    cube(model, edge, sign * 0.19, -0.115, 0, 0.082, 0.14, 0.101);
    cube(model, '#53cfc0', sign * 0.15, -0.146, 0.053, 0.068, 0.046, 0.017);
    cube(model, '#23888c', sign * 0.191, -0.091, 0.049, 0.041, 0.073, 0.025);
  }
  cube(model, '#503421', 0, -0.282, 0, 0.102, 0.205, 0.082);
  cube(model, '#b37a47', -0.013, -0.27, 0.043, 0.049, 0.156, 0.015);
  cube(model, edge, 0, -0.412, 0, 0.141, 0.091, 0.097);
  cube(model, '#42bbaf', 0, -0.412, 0.052, 0.081, 0.043, 0.018);
  sword.add(model);
  sword.visible = false;
  scene.add(sword);
  return sword;
}

export function createWorld(scene, camera) {
  addSky(scene);
  scene.add(new THREE.HemisphereLight('#d9ebff', '#9cb07a', 1.72));
  const sun = new THREE.DirectionalLight(sunColor, 1.85);
  sun.position.set(-7, 12, 7);
  scene.add(sun);
  addTerrain(scene);
  const shade = new THREE.MeshBasicMaterial({
    map: shadowTexture(), transparent: true, opacity: 0.52, depthWrite: false
  });
  addTrees(scene, shade);
  addVegetation(scene);
  const targetShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.85), shade.clone());
  targetShadow.rotation.x = -Math.PI / 2;
  scene.add(targetShadow);
  return { target: targetModel(scene), targetShadow, arm: wandModel(camera), sword: swordModel(scene) };
}

function drawPixels(ctx, rows, colors, offsetX = 0, offsetY = 0) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = colors[row[x]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(offsetX + x, offsetY + y, 1, 1);
    }
  });
}

const HEART = [
  ' KK KK  ', 'KRRKRRK ', 'KWRRRRK ', 'KRRRRDK ', ' KRRDK  ', '  KRK   ', '   K    '
];
const HUNGER = [
  '  KKK    ', ' KWWOK   ', 'KWOHOOK  ', 'KOOOOOK  ', ' KOOODK  ',
  '  KDDPKK ', '   KKPPK ', '     KPPK', '      KK '
];
const WAND = [
  '                ', '            KK  ', '           KTK  ', '          KTK   ',
  '         KTK    ', '        KTK     ', '       KTK      ', '      KTK       ',
  '     KTK        ', '    KBK         ', '   KBK          ', '  KBK           ',
  ' KBK            ', ' KB             ', ' K              '
];

export function drawHud() {
  const hearts = document.querySelector('#hearts').getContext('2d');
  const hunger = document.querySelector('#hunger').getContext('2d');
  for (let i = 0; i < 10; i++) {
    drawPixels(hearts, HEART, { K: '#25131a', R: '#ee4043', W: '#ffa0a0', D: '#b62130' }, i * 9, 1);
    drawPixels(hunger, HUNGER, { K: '#281917', O: '#de8646', W: '#ffcb85', H: '#f3a963', D: '#a04a2d', P: '#efe3aa' }, i * 9);
  }
  const wandColors = { K: '#3d291d', T: '#bf8b50', B: '#9e6637' };
  drawPixels(document.querySelector('#inventory-wand').getContext('2d'), WAND, wandColors);
  const brand = document.querySelector('#brand-wand').getContext('2d');
  drawPixels(brand, WAND, { K: '#6f825b', T: '#e0e4aa', B: '#b8c181' });
  drawPixels(brand, ['  S  ', '  S  ', 'SSWSS', '  S  ', '  S  '], { S: '#c8f0d4', W: '#f4fff0' }, 1, 1);
}

export function drawSpellIcon(canvas, spell) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (spell === 'diffindo') {
    drawPixels(ctx, SWORD, SWORD_COLORS, 4, 0);
  } else {
    const spark = ['  P  ', '  P  ', 'PPWPP', '  P  ', '  P  '];
    const colors = { P: '#dcb0ef', W: '#fcf0fe' };
    drawPixels(ctx, spark, colors, 6, 4);
    drawPixels(ctx, spark, colors, 1, 9);
    drawPixels(ctx, [' D ', 'DWD', ' D '], { D: '#bf94e8', W: '#fbf0ff' }, 11, 1);
  }
}
