import * as THREE from './vendor/three.module.min.js';
import { START, MOVE_LIMIT, createWorld, drawHud, drawSpellIcon, terrainHeight } from './world.js';

const game = document.querySelector('#game');
const world = document.querySelector('#world');
const reticle = document.querySelector('#reticle');
const status = document.querySelector('#game-status');
const reset = document.querySelector('#reset');
const castButton = document.querySelector('#cast');
const switchButton = document.querySelector('#switch');
const spellName = document.querySelector('#spell-name');
const spellIcon = document.querySelector('#spell-icon');
const moveButtons = [...document.querySelectorAll('[data-move]')];
const message = document.querySelector('#game-message');
const messageText = document.querySelector('#message-text');
const retry = document.querySelector('#retry');

const renderer = new THREE.WebGLRenderer({ alpha: false, antialias: false, powerPreference: 'low-power' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(61, 1, 0.055, 112);
camera.rotation.order = 'YXZ';
scene.add(camera);
const { target, targetShadow, arm, sword } = createWorld(scene, camera);
world.append(renderer.domElement);

const TARGET_Z = -4;
const EYE = 1.63;
const MOVE_SPEED = 2.65;
const SWORD_SPEED = 11.6;
const SWORD_RANGE = 21;
const DRAG_THRESHOLD = 6;

const keys = new Set();
const movePointers = new Map();
const buttonKeys = new Map();
const moveKey = {
  KeyW: 'up', KeyA: 'left', KeyS: 'down', KeyD: 'right',
  ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right'
};
let aimPointer;
let player = { ...START };
let spell = 'diffindo';
let projectile;
let pull;
let walking = 0;
let bob = 0;
let castMotion = 0;
let impact = 0;
let cooldown = 0;
let statusTimer = 0;
let contextLost = false;
let lastFrame;

const targetParts = [
  [-0.285, 1.385, -0.28, 0.285, 1.91, 0.27],
  [-0.29, 0.7, -0.19, 0.29, 1.405, 0.24],
  [-0.445, 0.74, -0.125, -0.262, 1.38, 0.14],
  [0.262, 0.74, -0.125, 0.445, 1.38, 0.14],
  [-0.26, 0, -0.146, 0.26, 0.72, 0.208]
];
const ray = new THREE.Ray();
const hitBox = new THREE.Box3();
const rayPoint = new THREE.Vector3();
const look = new THREE.Vector3();
const currentPoint = new THREE.Vector3();
const boltVisual = new THREE.Vector3();
const launchOffset = new THREE.Vector3();

const PARTICLE_LIMIT = 200;
const particles = [];
const particleMesh = new THREE.InstancedMesh(
  new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), PARTICLE_LIMIT
);
particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
particleMesh.frustumCulled = false;
particleMesh.count = 0;
scene.add(particleMesh);
const particleDummy = new THREE.Object3D();
const particleColor = new THREE.Color();
const teal = ['#e7fff4', '#a7fff2', '#4ae9dc', '#35bfae'];
const violet = ['#f9ecff', '#e8caff', '#bb77e9', '#9254c7'];
const white = ['#fffef1', '#d7fff2', '#f5feff'];

const slashMaterial = new THREE.SpriteMaterial({
  map: slashTexture(),
  transparent: true,
  depthWrite: false,
  depthTest: false,
  fog: false,
  opacity: 0
});
const slash = new THREE.Sprite(slashMaterial);
slash.visible = false;
slash.renderOrder = 2;
scene.add(slash);

function slashTexture() {
  const pixel = document.createElement('canvas');
  pixel.width = pixel.height = 32;
  const brush = pixel.getContext('2d');
  for (let i = 0; i < 25; i++) {
    const x = i + 3;
    const y = 25 - Math.floor(i * 0.73 + Math.sin(i / 8) * 2);
    const wide = i > 3 && i < 21;
    brush.fillStyle = '#3ce6cf61';
    brush.fillRect(x - 1, y - 2, 4, wide ? 7 : 4);
    brush.fillStyle = '#60f5d9';
    brush.fillRect(x, y, 2, wide ? 3 : 2);
    if (wide) {
      brush.fillStyle = '#ecfff6';
      brush.fillRect(x, y + 1, 2, 1);
    }
  }
  const map = new THREE.CanvasTexture(pixel);
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.NearestFilter;
  map.magFilter = THREE.NearestFilter;
  return map;
}

function announce(text) {
  status.textContent = text;
  statusTimer = 2.7;
}

function setSpell(name) {
  spell = name;
  game.dataset.spell = name;
  const label = name === 'diffindo' ? 'Diffindo' : 'Accio';
  spellName.textContent = label;
  switchButton.setAttribute('aria-label', 'החלפת לחש. הלחש הפעיל ' + label);
  drawSpellIcon(spellIcon, name);
}

function toggleSpell() {
  setSpell(spell === 'diffindo' ? 'accio' : 'diffindo');
  announce(spell === 'diffindo' ? 'שיגור חרב' : 'משיכת הדמות');
}

function clearInputs() {
  keys.clear();
  movePointers.clear();
  buttonKeys.clear();
  aimPointer = undefined;
  renderer.domElement.classList.remove('is-dragging');
  moveButtons.forEach((button) => button.classList.remove('is-held'));
}

function resetWorld(showStatus = false) {
  clearInputs();
  player = { ...START };
  target.position.set(0, 0, TARGET_Z);
  target.rotation.set(0, 0, 0);
  walking = bob = castMotion = impact = cooldown = 0;
  projectile = pull = undefined;
  particles.length = 0;
  particleMesh.count = 0;
  sword.visible = slash.visible = false;
  setSpell('diffindo');
  updateCamera(0);
  updateTargetShadow();
  updateReticle();
  if (showStatus) announce('העולם אופס');
}

function resize() {
  const { width, height } = world.getBoundingClientRect();
  if (width === 0 || height === 0) return;
  const aspect = width / height;
  const touchLayout = matchMedia('(any-pointer: coarse)').matches;
  const renderScale = Math.min(touchLayout ? 0.92 : 1.04, 1250 / width, 900 / height);
  renderer.setPixelRatio(renderScale);
  renderer.setSize(width, height, false);
  camera.aspect = aspect;
  camera.fov = aspect < 0.8 ? 66 : 61;
  camera.updateProjectionMatrix();
}

function updateCamera(step) {
  camera.position.set(player.x, EYE + bob, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
  camera.updateMatrixWorld();
  const aspect = camera.aspect;
  const portrait = aspect < 0.8;
  const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  arm.position.set(
    halfHeight * aspect * (portrait ? 0.43 : 0.83) + Math.sin(walking * 3.4) * bob,
    -halfHeight * (portrait ? 0.73 : 0.81) + Math.abs(bob) + castMotion * 0.145,
    -1.02 - castMotion * 0.16
  );
  const armAngle = portrait ? -0.15 : -0.39;
  arm.rotation.set(-0.25 - castMotion * 0.55, -0.11, armAngle + castMotion * 0.34);
  arm.scale.setScalar(portrait ? 0.63 : 0.84);
  castMotion = Math.max(0, castMotion - step * 3.8);
}

function updateTargetShadow() {
  targetShadow.position.set(target.position.x + 0.08, 0.014, target.position.z + 0.05);
  targetShadow.scale.setScalar(1 + target.position.y * 0.8);
  targetShadow.material.opacity = Math.max(0.18, 0.56 - target.position.y * 0.46);
}

function updateMovement(step) {
  const directions = new Set([...keys].map((key) => moveKey[key]));
  for (const { direction } of movePointers.values()) directions.add(direction);
  for (const direction of buttonKeys.values()) directions.add(direction);
  const right = Number(directions.has('right')) - Number(directions.has('left'));
  const forward = Number(directions.has('up')) - Number(directions.has('down'));
  let moved = false;
  if (right || forward) {
    const sin = Math.sin(player.yaw);
    const cos = Math.cos(player.yaw);
    const travel = step * MOVE_SPEED / Math.hypot(right, forward);
    const clampX = (x) => THREE.MathUtils.clamp(x, START.x - MOVE_LIMIT, START.x + MOVE_LIMIT);
    const clampZ = (z) => THREE.MathUtils.clamp(z, START.z - MOVE_LIMIT, START.z + MOVE_LIMIT);
    const nextX = clampX(player.x + (right * cos - forward * sin) * travel);
    const nextZ = clampZ(player.z + (-right * sin - forward * cos) * travel);
    const farFromTarget = (x, z) => Math.hypot(x - target.position.x, z - target.position.z) >= 0.64;
    if (farFromTarget(nextX, player.z)) {
      moved ||= Math.abs(nextX - player.x) > 0.0001;
      player.x = nextX;
    }
    if (farFromTarget(player.x, nextZ)) {
      moved ||= Math.abs(nextZ - player.z) > 0.0001;
      player.z = nextZ;
    }
  }
  walking += moved ? step * 3.3 : 0;
  const nextBob = moved ? Math.sin(walking * Math.PI * 2) * 0.028 : 0;
  bob = THREE.MathUtils.lerp(bob, nextBob, Math.min(1, step * 12));
}

function targetDistance(origin, direction, limit) {
  let nearest = Infinity;
  ray.set(origin, direction);
  for (const [left, base, back, right, top, front] of targetParts) {
    hitBox.min.set(left + target.position.x, base + target.position.y, back + target.position.z);
    hitBox.max.set(right + target.position.x, top + target.position.y, front + target.position.z);
    const point = ray.intersectBox(hitBox, rayPoint);
    if (!point) continue;
    const distance = origin.distanceTo(point);
    if (distance <= limit) nearest = Math.min(nearest, distance);
  }
  return nearest;
}

function terrainDistance(origin, direction, limit) {
  const samples = Math.max(1, Math.ceil(limit / 0.13));
  for (let i = 1; i <= samples; i++) {
    const distance = i * limit / samples;
    currentPoint.copy(origin).addScaledVector(direction, distance);
    if (currentPoint.y <= terrainHeight(currentPoint.x, currentPoint.z)) return distance;
  }
  return Infinity;
}

function updateReticle() {
  camera.getWorldDirection(look);
  const distance = targetDistance(camera.position, look, 14);
  reticle.classList.toggle('is-targeted', distance < Infinity && terrainDistance(camera.position, look, distance) === Infinity);
}

function addParticles(position, count, palette, { size, scatter, speed, life, gravity = 0, fill = 0 }) {
  for (let i = 0; i < count; i++) {
    if (particles.length === PARTICLE_LIMIT) particles.shift();
    const angle = Math.random() * Math.PI * 2;
    const radius = scatter * (0.55 + Math.random() * 0.45);
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const ageLimit = life * (0.62 + Math.random() * 0.65);
    particles.push({
      x: position.x + x * radius,
      y: position.y + (Math.random() - 0.5) * fill,
      z: position.z + z * radius,
      vx: x * speed * (0.3 + Math.random() * 0.6),
      vy: (Math.random() * 1.4 - 0.3) * speed,
      vz: z * speed * (0.3 + Math.random() * 0.6),
      gravity, age: 0, ageLimit, size: size * (0.65 + Math.random() * 0.6),
      color: palette[i % palette.length]
    });
  }
}

function updateParticles(step) {
  let n = 0;
  for (const particle of particles) {
    particle.age += step;
    if (particle.age >= particle.ageLimit) continue;
    particle.vy -= step * particle.gravity;
    particle.x += particle.vx * step;
    particle.y += particle.vy * step;
    particle.z += particle.vz * step;
    const scale = particle.size * Math.min(1, (1 - particle.age / particle.ageLimit) * 2.2);
    particleDummy.position.set(particle.x, particle.y, particle.z);
    particleDummy.scale.setScalar(scale);
    particleDummy.updateMatrix();
    particleMesh.setMatrixAt(n, particleDummy.matrix);
    particleMesh.setColorAt(n, particleColor.set(particle.color));
    particles[n++] = particle;
  }
  particles.length = n;
  particleMesh.count = n;
  if (n) {
    particleMesh.instanceMatrix.needsUpdate = true;
    particleMesh.instanceColor.needsUpdate = true;
  }
}

let audio;
function spellSound(kind) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    audio ??= new Audio();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const now = audio.currentTime;
    const notes = {
      launch: [[250, 78, 0.13, 0.046, 'triangle', 0]],
      hit: [[325, 119, 0.18, 0.052, 'triangle', 0], [780, 400, 0.14, 0.019, 'sine', 0]],
      accio: [[330, 620, 0.30, 0.038, 'sine', 0], [470, 820, 0.29, 0.029, 'triangle', 0.09]],
      land: [[390, 272, 0.15, 0.027, 'sine', 0]]
    };
    for (const [from, to, length, volume, wave, delay] of notes[kind]) {
      const start = now + delay;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(from, start);
      oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + length);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + length);
    }
  } catch {
    // A blocked or unavailable audio device should not affect the spells.
  }
}

function launchSword() {
  const origin = camera.position.clone().addScaledVector(look, 0.32);
  projectile = {
    origin,
    direction: look.clone(),
    distance: 0,
    age: 0,
    trail: 0
  };
  launchOffset.set(0.35, -0.31, 0).applyQuaternion(camera.quaternion);
  sword.visible = true;
  castMotion = 1;
  spellSound('launch');
  announce('החרב שוגרה');
}

function finishSword(hit, position) {
  projectile = undefined;
  sword.visible = false;
  cooldown = 0.19;
  if (hit) {
    impact = 0.33;
    slash.position.copy(position).lerp(camera.position, 0.045);
    slash.visible = true;
    addParticles(position, 33, teal, { size: 0.073, scatter: 0.19, speed: 3.05, life: 0.49, gravity: 2.7, fill: 0.49 });
    spellSound('hit');
    announce('החרב פגעה בדמות');
  } else {
    addParticles(position, 7, white, { size: 0.044, scatter: 0.07, speed: 0.65, life: 0.21, gravity: 1.2 });
    announce('החרב החטיאה');
  }
}

function updateSword(step) {
  if (!projectile) return;
  const bolt = projectile;
  const travel = Math.min(SWORD_SPEED * step, SWORD_RANGE - bolt.distance);
  boltVisual.copy(bolt.origin).addScaledVector(bolt.direction, bolt.distance);
  const hitDistance = targetDistance(boltVisual, bolt.direction, travel);
  const groundDistance = terrainDistance(boltVisual, bolt.direction, travel);
  if (hitDistance < Infinity || groundDistance < Infinity) {
    boltVisual.addScaledVector(bolt.direction, Math.min(hitDistance, groundDistance));
    finishSword(hitDistance <= groundDistance, boltVisual);
    return;
  }
  bolt.distance += travel;
  bolt.age += step;
  boltVisual.addScaledVector(bolt.direction, travel);
  if (bolt.distance >= SWORD_RANGE) {
    finishSword(false, boltVisual);
    return;
  }
  const initialOffset = Math.max(0, 1 - bolt.age / 0.23);
  boltVisual.addScaledVector(launchOffset, initialOffset * initialOffset);
  boltVisual.addScaledVector(bolt.direction, 0.36 * initialOffset);
  sword.position.copy(boltVisual);
  sword.scale.setScalar(1 - 0.42 * initialOffset);
  sword.quaternion.copy(camera.quaternion);
  sword.rotateZ(-0.86 + Math.sin(bolt.age * 9) * 0.14);
  sword.rotateY(-0.23);
  sword.rotateX(0.21);
  bolt.trail += step;
  while (bolt.trail >= 0.021) {
    bolt.trail -= 0.021;
    currentPoint.copy(boltVisual).addScaledVector(bolt.direction, -0.17 - bolt.trail * SWORD_SPEED);
    currentPoint.x -= 0.12;
    currentPoint.y -= 0.12;
    addParticles(currentPoint, 2, white, { size: 0.072, scatter: 0.07, speed: 0.5, life: 0.28, fill: 0.12 });
  }
}

function updateImpact(step) {
  if (impact === 0) return;
  const fraction = 1 - impact / 0.33;
  slash.scale.setScalar(0.85 + fraction * 0.75);
  slashMaterial.opacity = 1 - fraction ** 1.5;
  target.rotation.z = -0.075 * Math.sin(fraction * Math.PI);
  impact = Math.max(0, impact - step);
  if (impact === 0) {
    slash.visible = false;
    target.rotation.z = 0;
  }
}

function startPull() {
  const aimDistance = targetDistance(camera.position, look, 14);
  if (aimDistance === Infinity || terrainDistance(camera.position, look, aimDistance) !== Infinity) {
    announce('כוונו את הכוונת אל הדמות');
    return;
  }
  pull = { fromX: target.position.x, fromZ: target.position.z, age: 0, sparks: 0 };
  castMotion = 1;
  currentPoint.copy(target.position).y += 0.83;
  addParticles(currentPoint, 22, violet, { size: 0.068, scatter: 0.54, speed: 0.95, life: 0.62, fill: 1.6 });
  spellSound('accio');
  announce('הדמות נמשכת');
}

function updatePull(step) {
  if (!pull) return;
  pull.age += step;
  const liftTime = 0.34;
  const pullTime = 0.83;
  const progress = THREE.MathUtils.clamp((pull.age - liftTime) / pullTime, 0, 1);
  const lift = Math.min(1, pull.age / liftTime);
  const easing = progress * progress * (3 - 2 * progress);
  if (progress > 0) {
    const dx = pull.fromX - player.x;
    const dz = pull.fromZ - player.z;
    const distance = Math.hypot(dx, dz);
    const portion = distance > 2 ? 2 / distance : 1;
    const toX = player.x + dx * portion;
    const toZ = player.z + dz * portion;
    target.position.x = THREE.MathUtils.lerp(pull.fromX, toX, easing);
    target.position.z = THREE.MathUtils.lerp(pull.fromZ, toZ, easing);
  }
  target.position.y = 0.69 * Math.sin(lift * Math.PI / 2) * (1 - progress ** 2);
  pull.sparks += step;
  if (pull.sparks >= 0.034) {
    pull.sparks %= 0.034;
    currentPoint.copy(target.position).y += 0.90;
    addParticles(currentPoint, 4, violet, { size: 0.064, scatter: 0.51, speed: 0.65, life: 0.39, fill: 1.85 });
  }
  if (progress === 1) {
    pull = undefined;
    cooldown = 0.21;
    addParticles(target.position, 11, violet, { size: 0.053, scatter: 0.34, speed: 0.82, life: 0.34 });
    spellSound('land');
    announce('הדמות נחתה מולכם');
  }
  updateTargetShadow();
}

function cast() {
  if (contextLost || projectile || pull || cooldown > 0) return;
  updateCamera(0);
  camera.getWorldDirection(look);
  if (spell === 'diffindo') launchSword();
  else startPull();
}

function drag(event) {
  if (aimPointer?.id !== event.pointerId) return;
  if (!aimPointer.dragging) {
    if (Math.hypot(event.clientX - aimPointer.startX, event.clientY - aimPointer.startY) < DRAG_THRESHOLD) return;
    aimPointer.dragging = true;
    renderer.domElement.classList.add('is-dragging');
  }
  player.yaw -= (event.clientX - aimPointer.x) * 0.0042;
  player.pitch = THREE.MathUtils.clamp(player.pitch - (event.clientY - aimPointer.y) * 0.0037, -1.3, 1.3);
  aimPointer.x = event.clientX;
  aimPointer.y = event.clientY;
}

function endAim(event) {
  if (aimPointer?.id !== event.pointerId) return;
  if (event.type === 'pointerup') drag(event);
  const shouldCast = event.type === 'pointerup' && event.pointerType !== 'touch' && !aimPointer.dragging;
  aimPointer = undefined;
  renderer.domElement.classList.remove('is-dragging');
  if (shouldCast) cast();
}

function updateMoveButton(button) {
  const held = buttonKeys.has(button) || [...movePointers.values()].some((pointer) => pointer.button === button);
  button.classList.toggle('is-held', held);
}

const surface = renderer.domElement;
surface.addEventListener('pointerdown', (event) => {
  if (contextLost || aimPointer || event.button !== 0) return;
  aimPointer = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, dragging: false };
  surface.setPointerCapture(event.pointerId);
});
surface.addEventListener('pointermove', drag);
surface.addEventListener('pointerup', endAim);
surface.addEventListener('pointercancel', endAim);
surface.addEventListener('lostpointercapture', endAim);

for (const button of moveButtons) {
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || contextLost) return;
    event.preventDefault();
    movePointers.set(event.pointerId, { button, direction: button.dataset.move });
    button.setPointerCapture(event.pointerId);
    updateMoveButton(button);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(type, (event) => {
      movePointers.delete(event.pointerId);
      updateMoveButton(button);
    });
  }
  button.addEventListener('keydown', (event) => {
    if (event.code !== 'Space' && event.code !== 'Enter') return;
    event.preventDefault();
    buttonKeys.set(button, button.dataset.move);
    updateMoveButton(button);
  });
  const release = (event) => {
    if (event.type === 'keyup' && event.code !== 'Space' && event.code !== 'Enter') return;
    buttonKeys.delete(button);
    updateMoveButton(button);
  };
  button.addEventListener('keyup', release);
  button.addEventListener('blur', release);
}

window.addEventListener('keydown', (event) => {
  if (contextLost || event.altKey || event.ctrlKey || event.metaKey) return;
  if (moveKey[event.code]) {
    event.preventDefault();
    keys.add(event.code);
  } else if (event.code === 'KeyF' && !event.repeat) {
    event.preventDefault();
    toggleSpell();
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', clearInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearInputs();
  lastFrame = undefined;
});

castButton.addEventListener('click', cast);
switchButton.addEventListener('click', toggleSpell);
reset.addEventListener('click', () => resetWorld(true));
retry.addEventListener('click', () => location.reload());
surface.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  contextLost = true;
  clearInputs();
  game.classList.remove('is-playing');
  messageText.textContent = 'תצוגת התלת-ממד הופסקה.';
  retry.hidden = message.hidden = false;
});
surface.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  lastFrame = undefined;
  retry.hidden = message.hidden = true;
  resize();
  game.classList.add('is-playing');
});
new ResizeObserver(resize).observe(world);

function frame(time) {
  requestAnimationFrame(frame);
  if (contextLost || document.hidden) return;
  const step = lastFrame === undefined ? 0 : Math.min(0.05, (time - lastFrame) / 1000);
  lastFrame = time;
  cooldown = Math.max(0, cooldown - step);
  if (statusTimer > 0) {
    statusTimer = Math.max(0, statusTimer - step);
    if (statusTimer === 0) status.textContent = '';
  }
  updateMovement(step);
  updateCamera(step);
  updateSword(step);
  updatePull(step);
  updateImpact(step);
  updateParticles(step);
  updateReticle();
  renderer.render(scene, camera);
}

drawHud();
resize();
resetWorld();
renderer.render(scene, camera);
message.hidden = true;
game.classList.add('is-playing');
for (const button of [castButton, switchButton, reset, ...moveButtons]) button.disabled = false;
requestAnimationFrame(frame);
