import * as THREE from 'three';

const container = document.getElementById('game-container');
const scoreEl = document.getElementById('score-val');
const waveEl = document.getElementById('wave-val');
const hpBarEl = document.getElementById('hp-bar');
const killsEl = document.getElementById('kills-val');
const bossHudEl = document.getElementById('boss-hud');
const bossNameEl = document.getElementById('boss-name');
const bossHpBarEl = document.getElementById('boss-hp-bar');
const activeBuffsEl = document.getElementById('active-buffs');
const crosshairEl = document.getElementById('crosshair');
const startScreen = document.getElementById('start-screen');
const gameOverScreen = document.getElementById('game-over-screen');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060913);
scene.fog = new THREE.FogExp2(0x060913, 0.018);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 140);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
container.prepend(renderer.domElement);

const ambientLight = new THREE.AmbientLight(0x88a4d4, 0.8);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0x00f0ff, 1.4);
dirLight.position.set(18, 30, 14);
scene.add(dirLight);

const pointLight = new THREE.PointLight(0xa855f7, 2.2, 35);
pointLight.position.set(0, 6, 0);
scene.add(pointLight);

const ARENA_HALF = 34;
const floorGeo = new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2);
const floorMat = new THREE.MeshStandardMaterial({ color: 0x0e1526, roughness: 0.7, metalness: 0.2 });
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

const grid = new THREE.GridHelper(ARENA_HALF * 2, 34, 0x00f0ff, 0x1e293b);
grid.position.y = 0.02;
scene.add(grid);

const coverBoxes = [];
const coverDefs = [
    { x: 0, z: 0, w: 4, h: 4.5, d: 4 },
    { x: -12, z: -10, w: 5, h: 3.5, d: 3 },
    { x: 12, z: -10, w: 5, h: 3.5, d: 3 },
    { x: -12, z: 10, w: 5, h: 3.5, d: 3 },
    { x: 12, z: 10, w: 5, h: 3.5, d: 3 },
    { x: 0, z: -18, w: 8, h: 3, d: 2.5 },
    { x: 0, z: 18, w: 8, h: 3, d: 2.5 }
];

const coverMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x0b192c, roughness: 0.4, metalness: 0.5 });
const coverEdgeMat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });

coverDefs.forEach(def => {
    const geo = new THREE.BoxGeometry(def.w, def.h, def.d);
    const mesh = new THREE.Mesh(geo, coverMat);
    mesh.position.set(def.x, def.h / 2, def.z);
    scene.add(mesh);

    const edges = new THREE.EdgesGeometry(geo);
    const line = new THREE.LineSegments(edges, coverEdgeMat);
    mesh.add(line);

    coverBoxes.push({
        minX: def.x - def.w / 2,
        maxX: def.x + def.w / 2,
        minZ: def.z - def.d / 2,
        maxZ: def.z + def.d / 2,
        height: def.h
    });
});

const BUFF_INFO = {
    speed:  { label: 'ШВИДКІСТЬ', color: '#38bdf8', hex: 0x38bdf8, duration: 8.0 },
    damage: { label: '2X УРОН',   color: '#f97316', hex: 0xf97316, duration: 8.0 }
};

let gameRunning = false;
let score = 0;
let kills = 0;
let wave = 1;
let enemiesToSpawn = 6;
let spawnTimer = 0;
let ambientPickupTimer = 0;
let fireCooldown = 0;
let pitch = 0;
let yaw = 0;

const player = {
    pos: new THREE.Vector3(0, 2.2, 22),
    velY: 0,
    radius: 0.9,
    baseSpeed: 11,
    hp: 100,
    maxHp: 100,
    invuln: 0,
    buffs: {}
};

const keys = {};
const bullets = [];
const enemies = [];
const pickups = [];
let boss = null;

const bulletGeo = new THREE.SphereGeometry(0.18, 8, 8);
const playerBulletMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
const boostBulletMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
const enemyBulletMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });

const enemyGeo = new THREE.OctahedronGeometry(1.15, 0);
const enemyMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0x4c0519, roughness: 0.3, metalness: 0.6 });

const bossGeo = new THREE.IcosahedronGeometry(2.6, 1);
const bossMat = new THREE.MeshStandardMaterial({ color: 0xff2a55, emissive: 0x450a0a, roughness: 0.25, metalness: 0.75 });

const pickupGeo = new THREE.BoxGeometry(1.0, 1.0, 1.0);

function updateHUD() {
    scoreEl.textContent = score.toLocaleString();
    waveEl.textContent = wave;
    killsEl.textContent = kills;
    hpBarEl.style.width = `${(player.hp / player.maxHp) * 100}%`;

    activeBuffsEl.innerHTML = '';
    for (const [key, time] of Object.entries(player.buffs)) {
        if (time > 0 && BUFF_INFO[key]) {
            const info = BUFF_INFO[key];
            const div = document.createElement('div');
            div.className = 'buff-badge';
            div.style.borderLeftColor = info.color;
            div.style.color = info.color;
            div.textContent = `${info.label} — ${time.toFixed(1)}с`;
            activeBuffsEl.appendChild(div);
        }
    }
}

function collidesWithCover(x, z, r) {
    return coverBoxes.some(b =>
        x + r > b.minX && x - r < b.maxX &&
        z + r > b.minZ && z - r < b.maxZ
    );
}

function findSafeArenaSpot(radius = 1.5) {
    for (let i = 0; i < 25; i++) {
        const x = (Math.random() * 2 - 1) * (ARENA_HALF - 5);
        const z = (Math.random() * 2 - 1) * (ARENA_HALF - 5);
        if (!collidesWithCover(x, z, radius)) {
            return { x, z };
        }
    }
    return { x: 0, z: -14 };
}

function resetGame() {
    score = 0;
    kills = 0;
    wave = 1;
    enemiesToSpawn = 6;
    spawnTimer = 1.0;
    ambientPickupTimer = 5.0;
    fireCooldown = 0;
    yaw = 0;
    pitch = 0;

    player.pos.set(0, 2.2, 22);
    player.velY = 0;
    player.hp = 100;
    player.invuln = 0;
    player.buffs = {};

    bullets.forEach(b => scene.remove(b.mesh));
    bullets.length = 0;

    enemies.forEach(e => scene.remove(e.mesh));
    enemies.length = 0;

    pickups.forEach(p => scene.remove(p.mesh));
    pickups.length = 0;

    if (boss) {
        scene.remove(boss.mesh);
        boss = null;
    }
    bossHudEl.classList.add('hidden');
    updateHUD();
}

function spawnEnemy() {
    const angle = Math.random() * Math.PI * 2;
    const dist = 24 + Math.random() * 6;
    const ex = Math.max(-ARENA_HALF + 3, Math.min(ARENA_HALF - 3, Math.cos(angle) * dist));
    const ez = Math.max(-ARENA_HALF + 3, Math.min(ARENA_HALF - 3, Math.sin(angle) * dist));

    const mesh = new THREE.Mesh(enemyGeo, enemyMat.clone());
    mesh.position.set(ex, 2.1, ez);
    scene.add(mesh);

    enemies.push({
        mesh,
        hp: 40 + wave * 12,
        speed: 4.5 + wave * 0.35,
        shootTimer: 1.4 + Math.random() * 1.4
    });
}

function spawnBoss() {
    const bossLevel = Math.floor(wave / 3);
    const spot = findSafeArenaSpot(3.0);
    const maxHp = 700 + bossLevel * 450;

    const mesh = new THREE.Mesh(bossGeo, bossMat.clone());
    mesh.position.set(spot.x, 3.2, spot.z);
    scene.add(mesh);

    boss = {
        mesh,
        hp: maxHp,
        maxHp,
        speed: 4.2 + bossLevel * 0.4,
        attackTimer: 0,
        dashTimer: 0,
        dashVel: new THREE.Vector3()
    };

    bossNameEl.textContent = `КОЛОС «ТИТАН» (РІВЕНЬ ${bossLevel})`;
    bossHpBarEl.style.width = '100%';
    bossHudEl.classList.remove('hidden');
}

function spawnPickup(x, z, forcedType = null) {
    const types = ['heal', 'speed', 'damage'];
    const type = forcedType || types[Math.floor(Math.random() * types.length)];
    const colorHex = type === 'heal' ? 0x4ade80 : BUFF_INFO[type].hex;

    const mat = new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 0.35 });
    const mesh = new THREE.Mesh(pickupGeo, mat);
    mesh.position.set(x, 1.1, z);
    scene.add(mesh);

    pickups.push({ mesh, type, life: 18 });
}

function shootPlayerBullet() {
    if (fireCooldown > 0) return;
    fireCooldown = 0.16;

    const hasDoubleDamage = player.buffs.damage > 0;
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')).normalize();
    const mesh = new THREE.Mesh(bulletGeo, hasDoubleDamage ? boostBulletMat : playerBulletMat);
    mesh.position.copy(player.pos).addScaledVector(dir, 1.2);
    scene.add(mesh);

    bullets.push({
        mesh,
        vel: dir.multiplyScalar(42),
        fromPlayer: true,
        damage: hasDoubleDamage ? 50 : 25,
        life: 2.0
    });
}

function damagePlayer(amount) {
    if (player.invuln > 0 || !gameRunning) return;
    player.hp = Math.max(0, player.hp - amount);
    player.invuln = 0.65;
    updateHUD();
    if (player.hp <= 0) {
        endGame();
    }
}

function update(dt) {
    if (!gameRunning) return;

    if (fireCooldown > 0) fireCooldown -= dt;
    if (player.invuln > 0) player.invuln -= dt;

    for (const key in player.buffs) {
        if (player.buffs[key] > 0) {
            player.buffs[key] = Math.max(0, player.buffs[key] - dt);
        }
    }

    ambientPickupTimer -= dt;
    if (ambientPickupTimer <= 0 && pickups.length < 4) {
        ambientPickupTimer = 6.5;
        const spot = findSafeArenaSpot(1.2);
        spawnPickup(spot.x, spot.z);
    }

    const moveSpeed = player.baseSpeed * (player.buffs.speed > 0 ? 1.45 : 1);
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const moveDir = new THREE.Vector3();

    if (keys['KeyW'] || keys['ArrowUp']) moveDir.add(forward);
    if (keys['KeyS'] || keys['ArrowDown']) moveDir.sub(forward);
    if (keys['KeyD'] || keys['ArrowRight']) moveDir.add(right);
    if (keys['KeyA'] || keys['ArrowLeft']) moveDir.sub(right);

    if (moveDir.lengthSq() > 0) {
        moveDir.normalize();
        const nextX = Math.max(-ARENA_HALF + 1.2, Math.min(ARENA_HALF - 1.2, player.pos.x + moveDir.x * moveSpeed * dt));
        if (!collidesWithCover(nextX, player.pos.z, player.radius)) {
            player.pos.x = nextX;
        }

        const nextZ = Math.max(-ARENA_HALF + 1.2, Math.min(ARENA_HALF - 1.2, player.pos.z + moveDir.z * moveSpeed * dt));
        if (!collidesWithCover(player.pos.x, nextZ, player.radius)) {
            player.pos.z = nextZ;
        }
    }

    if (keys['Space'] && player.pos.y <= 2.21) {
        player.velY = 8.5;
    }
    player.velY -= 22 * dt;
    player.pos.y += player.velY * dt;
    if (player.pos.y < 2.2) {
        player.pos.y = 2.2;
        player.velY = 0;
    }

    camera.position.copy(player.pos);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;

    // Хвилі та спавн ворогів / босів
    if (!boss) {
        if (enemiesToSpawn > 0) {
            spawnTimer -= dt;
            if (spawnTimer <= 0) {
                spawnEnemy();
                enemiesToSpawn--;
                spawnTimer = Math.max(0.55, 1.5 - wave * 0.08);
            }
        } else if (enemies.length === 0) {
            wave++;
            if (wave % 3 === 0) {
                spawnBoss();
            } else {
                enemiesToSpawn = 6 + wave * 3;
            }
            updateHUD();
        }
    }

    // Оновлення боса
    if (boss) {
        boss.mesh.rotation.y += 1.5 * dt;
        boss.attackTimer += dt;

        const toPlayer = new THREE.Vector3().subVectors(player.pos, boss.mesh.position);
        toPlayer.y = 0;
        const dist = toPlayer.length();
        if (dist > 0.1) toPlayer.normalize();

        if (boss.dashTimer > 0) {
            boss.dashTimer -= dt;
            const nx = Math.max(-ARENA_HALF + 3, Math.min(ARENA_HALF - 3, boss.mesh.position.x + boss.dashVel.x * dt));
            const nz = Math.max(-ARENA_HALF + 3, Math.min(ARENA_HALF - 3, boss.mesh.position.z + boss.dashVel.z * dt));
            if (!collidesWithCover(nx, nz, 2.5)) {
                boss.mesh.position.x = nx;
                boss.mesh.position.z = nz;
            } else {
                boss.dashTimer = 0;
            }
        } else {
            const nx = Math.max(-ARENA_HALF + 3, Math.min(ARENA_HALF - 3, boss.mesh.position.x + toPlayer.x * boss.speed * dt));
            const nz = Math.max(-ARENA_HALF + 3, Math.min(ARENA_HALF - 3, boss.mesh.position.z + toPlayer.z * boss.speed * dt));
            if (!collidesWithCover(nx, nz, 2.5)) {
                boss.mesh.position.x = nx;
                boss.mesh.position.z = nz;
            }
        }

        if (boss.attackTimer >= 4.2 && boss.dashTimer <= 0) {
            boss.attackTimer = 0;
            boss.dashTimer = 0.35;
            boss.dashVel.copy(toPlayer).multiplyScalar(22);

            // Залп з 3 плазмових куль
            [-0.22, 0, 0.22].forEach(spread => {
                const shotDir = toPlayer.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spread).normalize();
                const bMesh = new THREE.Mesh(bulletGeo, enemyBulletMat);
                bMesh.position.copy(boss.mesh.position);
                scene.add(bMesh);
                bullets.push({
                    mesh: bMesh,
                    vel: shotDir.multiplyScalar(20),
                    fromPlayer: false,
                    damage: 18,
                    life: 3.5
                });
            });
        }

        if (boss.mesh.position.distanceTo(player.pos) < 3.4) {
            damagePlayer(24);
        }
    }

    // Оновлення звичайних ворогів
    for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        e.mesh.rotation.y += 2.2 * dt;
        e.mesh.rotation.x += 1.1 * dt;

        const toPlayer = new THREE.Vector3().subVectors(player.pos, e.mesh.position);
        toPlayer.y = 0;
        const dist = toPlayer.length();
        if (dist > 0.1) {
            toPlayer.normalize();
            const nx = e.mesh.position.x + toPlayer.x * e.speed * dt;
            const nz = e.mesh.position.z + toPlayer.z * e.speed * dt;
            if (!collidesWithCover(nx, nz, 1.1)) {
                e.mesh.position.x = nx;
                e.mesh.position.z = nz;
            }
        }

        if (dist < 2.0) {
            damagePlayer(18);
        }

        e.shootTimer -= dt;
        if (e.shootTimer <= 0 && dist < 38) {
            e.shootTimer = Math.max(1.0, 2.3 - wave * 0.1);
            const aimDir = new THREE.Vector3().subVectors(player.pos, e.mesh.position).normalize();
            const bMesh = new THREE.Mesh(bulletGeo, enemyBulletMat);
            bMesh.position.copy(e.mesh.position);
            scene.add(bMesh);
            bullets.push({
                mesh: bMesh,
                vel: aimDir.multiplyScalar(18),
                fromPlayer: false,
                damage: 14,
                life: 3.5
            });
        }
    }

    // Оновлення куль
    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.life -= dt;
        b.mesh.position.addScaledVector(b.vel, dt);

        const hitWall = coverBoxes.some(box =>
            b.mesh.position.x > box.minX && b.mesh.position.x < box.maxX &&
            b.mesh.position.z > box.minZ && b.mesh.position.z < box.maxZ &&
            b.mesh.position.y < box.height
        );

        if (hitWall || b.life <= 0 || b.mesh.position.y < 0 || Math.abs(b.mesh.position.x) > ARENA_HALF + 5 || Math.abs(b.mesh.position.z) > ARENA_HALF + 5) {
            scene.remove(b.mesh);
            bullets.splice(i, 1);
            continue;
        }

        if (b.fromPlayer) {
            let hitTarget = false;

            if (boss && b.mesh.position.distanceTo(boss.mesh.position) < 2.85) {
                boss.hp -= b.damage;
                hitTarget = true;
                bossHpBarEl.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;

                if (boss.hp <= 0) {
                    kills++;
                    score += 1000;
                    spawnPickup(boss.mesh.position.x - 1.5, boss.mesh.position.z, 'heal');
                    spawnPickup(boss.mesh.position.x + 1.5, boss.mesh.position.z, 'damage');
                    scene.remove(boss.mesh);
                    boss = null;
                    bossHudEl.classList.add('hidden');
                    wave++;
                    enemiesToSpawn = 6 + wave * 3;
                    updateHUD();
                }
            }

            if (!hitTarget) {
                for (let j = enemies.length - 1; j >= 0; j--) {
                    const e = enemies[j];
                    if (b.mesh.position.distanceTo(e.mesh.position) < 1.45) {
                        e.hp -= b.damage;
                        hitTarget = true;
                        if (e.hp <= 0) {
                            kills++;
                            score += 150;
                            if (Math.random() < 0.28) {
                                spawnPickup(e.mesh.position.x, e.mesh.position.z);
                            }
                            scene.remove(e.mesh);
                            enemies.splice(j, 1);
                        }
                        updateHUD();
                        break;
                    }
                }
            }

            if (hitTarget) {
                scene.remove(b.mesh);
                bullets.splice(i, 1);
            }
        } else {
            if (b.mesh.position.distanceTo(player.pos) < 1.25) {
                damagePlayer(b.damage);
                scene.remove(b.mesh);
                bullets.splice(i, 1);
            }
        }
    }

    // Підбір бустів
    for (let i = pickups.length - 1; i >= 0; i--) {
        const p = pickups[i];
        p.life -= dt;
        p.mesh.rotation.y += 2.5 * dt;
        p.mesh.rotation.x += 1.2 * dt;

        if (p.mesh.position.distanceTo(player.pos) < 2.2) {
            if (p.type === 'heal') {
                player.hp = Math.min(player.maxHp, player.hp + 35);
            } else if (BUFF_INFO[p.type]) {
                player.buffs[p.type] = BUFF_INFO[p.type].duration;
            }
            score += 100;
            updateHUD();
            scene.remove(p.mesh);
            pickups.splice(i, 1);
            continue;
        }

        if (p.life <= 0) {
            scene.remove(p.mesh);
            pickups.splice(i, 1);
        }
    }

    updateHUD();
}

let lastTime = performance.now();
function animate(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    update(dt);
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
}

function startGame() {
    resetGame();
    gameRunning = true;
    startScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
    crosshairEl.classList.remove('hidden');
    renderer.domElement.requestPointerLock?.();
}

function endGame() {
    gameRunning = false;
    crosshairEl.classList.add('hidden');
    document.exitPointerLock?.();
    document.getElementById('final-score').textContent = score.toLocaleString();
    document.getElementById('final-kills').textContent = kills;
    gameOverScreen.classList.remove('hidden');
}

window.addEventListener('keydown', e => keys[e.code] = true);
window.addEventListener('keyup', e => keys[e.code] = false);

window.addEventListener('mousemove', e => {
    if (!gameRunning || document.pointerLockElement !== renderer.domElement) return;
    const sensitivity = 0.0022;
    yaw -= e.movementX * sensitivity;
    pitch -= e.movementY * sensitivity;
    const maxPitch = Math.PI / 2 - 0.05;
    pitch = Math.max(-maxPitch, Math.min(maxPitch, pitch));
});

window.addEventListener('mousedown', e => {
    if (!gameRunning || e.button !== 0) return;
    if (document.pointerLockElement !== renderer.domElement) {
        renderer.domElement.requestPointerLock?.();
    }
    shootPlayerBullet();
});

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

document.getElementById('start-btn').addEventListener('click', startGame);
document.getElementById('restart-btn').addEventListener('click', startGame);

requestAnimationFrame(animate);