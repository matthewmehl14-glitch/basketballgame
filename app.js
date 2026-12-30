import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, set, onValue, update } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

// ==================== FIREBASE SETUP ====================
const firebaseConfig = {
    apiKey: "AIzaSyCQptxDU5Oz3L_LiTOaUTg7Yvz0Gpk-sYg",
    authDomain: "basketball-b802a.firebaseapp.com",
    projectId: "basketball-b802a",
    storageBucket: "basketball-b802a.firebasestorage.app",
    messagingSenderId: "1013140828186",
    appId: "1:1013140828186:web:c18169ca8a6ff5822361a3",
    measurementId: "G-7WLD9B97QR"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// ==================== GAME STATE ====================
let currentRoom = null;
let playerRole = null;
let myScore = 0;
let iAmReady = false;
let currentTimerVal = 30;
let roomStatus = 'waiting';

let powerValue = 0;
let powerDir = 1;
const powerSpeedPerSec = 90; // Frame-rate independent (matches 1.5 @ 60fps)
let lastShotTime = 0;

const lobby = document.getElementById('lobby');
const gameArea = document.getElementById('gameArea');
const displayRoomCode = document.getElementById('displayRoomCode');
const p1ScoreEl = document.getElementById('p1Score');
const p2ScoreEl = document.getElementById('p2Score');
const timerEl = document.getElementById('timer');
const gameWrapper = document.getElementById('gameWrapper');
const canvas = document.getElementById('gameCanvas');
const statusTextEl = document.getElementById('statusText');
const powerCursorEl = document.getElementById('powerCursor');
const rematchOverlay = document.getElementById('rematchOverlay');
const winnerText = document.getElementById('winnerText');
const readyBtn = document.getElementById('readyBtn');
const readyText = document.getElementById('readyText');

// ==================== PROCEDURAL PBR TEXTURES ====================
function createCourtTextures() {
    const size = 512;
    const colorCanvas = document.createElement('canvas');
    const roughCanvas = document.createElement('canvas');
    colorCanvas.width = roughCanvas.width = size;
    colorCanvas.height = roughCanvas.height = size;
    const cCtx = colorCanvas.getContext('2d');
    const rCtx = roughCanvas.getContext('2d');

    // Dark polished arcade wood planks
    cCtx.fillStyle = '#0c111d';
    cCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#3a3a3a';
    rCtx.fillRect(0, 0, size, size);

    const plankW = 32;
    for (let x = 0; x < size; x += plankW) {
        const shade = 14 + Math.floor(Math.random() * 12);
        cCtx.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 18})`;
        cCtx.fillRect(x, 0, plankW - 1, size);

        const rVal = 40 + Math.floor(Math.random() * 35);
        rCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
        rCtx.fillRect(x, 0, plankW - 1, size);

        // Subtle grain streaks
        for (let i = 0; i < 18; i++) {
            const gx = x + Math.random() * plankW;
            cCtx.fillStyle = 'rgba(255,255,255,0.025)';
            cCtx.fillRect(gx, 0, 1, size);
        }
    }

    // Glowing court key / arc lines
    cCtx.strokeStyle = '#00d8ff';
    cCtx.lineWidth = 4;
    cCtx.strokeRect(48, 20, 160, 260);
    cCtx.strokeRect(304, 20, 160, 260);
    cCtx.beginPath();
    cCtx.arc(256, 480, 220, Math.PI, Math.PI * 2);
    cCtx.stroke();

    const map = new THREE.CanvasTexture(colorCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    return { map, roughnessMap };
}

function createBasketballTextures() {
    const size = 512;
    const colorCanvas = document.createElement('canvas');
    const bumpCanvas = document.createElement('canvas');
    colorCanvas.width = bumpCanvas.width = size;
    colorCanvas.height = bumpCanvas.height = size;
    const cCtx = colorCanvas.getContext('2d');
    const bCtx = bumpCanvas.getContext('2d');

    cCtx.fillStyle = '#d95314';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#606060';
    bCtx.fillRect(0, 0, size, size);

    // Pebbled leather micro-texture
    for (let i = 0; i < 9000; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const v = 130 + Math.floor(Math.random() * 110);
        bCtx.fillStyle = `rgb(${v},${v},${v})`;
        bCtx.fillRect(x, y, 2, 2);
        cCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,140,60,0.12)' : 'rgba(60,15,0,0.12)';
        cCtx.fillRect(x, y, 2, 2);
    }

    // Black rubber seams
    const drawSeams = (ctx, color, width) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(0, size / 2); ctx.lineTo(size, size / 2);
        ctx.moveTo(size / 2, 0); ctx.lineTo(size / 2, size);
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(size * 0.25, size / 2, size * 0.18, size * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(size * 0.75, size / 2, size * 0.18, size * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
    };

    drawSeams(cCtx, '#161616', 7);
    drawSeams(bCtx, '#101010', 9);

    const map = new THREE.CanvasTexture(colorCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    return { map, bumpMap };
}

function createBrushedMetalMap() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#555';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
        const v = 50 + Math.floor(Math.random() * 55);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, 256, 1);
    }
    return new THREE.CanvasTexture(c);
}

// ==================== THREE.JS 3D ENGINE ====================
let scene, camera, renderer, composer, bloomPass, colorGradePass;
let ledInstancedMesh, volumetricMats = [], dustParticles;
let ballGeo, ballMat;
let activeBalls = [];
let threeInitialized = false;
const baseCamPos = new THREE.Vector3(0, 2.35, 5.1);

// Custom Color Grading + Vignette + Frenzy Tint Shader
const ColorGradingShader = {
    uniforms: {
        tDiffuse: { value: null },
        uContrast: { value: 1.12 },
        uSaturation: { value: 1.18 },
        uVignette: { value: 0.42 },
        uFrenzy: { value: 0.0 }
    },
    vertexShader: `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uContrast;
        uniform float uSaturation;
        uniform float uVignette;
        uniform float uFrenzy;
        varying vec2 vUv;

        void main() {
            vec4 tex = texture2D(tDiffuse, vUv);
            vec3 col = tex.rgb;

            // Contrast around mid-gray
            col = (col - 0.5) * uContrast + 0.5;

            // Saturation
            float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
            col = mix(vec3(luma), col, uSaturation);

            // Split-toning: cool deep blue shadows, crisp warm/cyan highlights
            vec3 shadowTint = vec3(0.88, 0.94, 1.08);
            vec3 highlightTint = vec3(1.04, 1.01, 0.98);
            col *= mix(shadowTint, highlightTint, smoothstep(0.15, 0.85, luma));

            // 3-Point Frenzy crimson color grade push
            vec3 frenzyTint = vec3(1.22, 0.86, 0.88);
            col = mix(col, col * frenzyTint, uFrenzy);

            // Cinematic vignette
            vec2 centered = vUv - 0.5;
            float dist = length(centered);
            float vig = smoothstep(0.85, 0.25, dist);
            col *= mix(1.0 - uVignette, 1.0, vig);

            gl_FragColor = vec4(clamp(col, 0.0, 1.0), tex.a);
        }
    `
};

// Custom Volumetric Light Cone Shader
function createVolumetricCone(colorHex, x, y, z) {
    const geo = new THREE.ConeGeometry(2.1, 5.2, 32, 1, true);
    const mat = new THREE.ShaderMaterial({
        uniforms: {
            uColor: { value: new THREE.Color(colorHex) },
            uIntensity: { value: 0.34 }
        },
        vertexShader: `
            varying vec3 vNormal;
            varying vec3 vWorldPos;
            varying vec2 vUv;
            void main() {
                vUv = uv;
                vNormal = normalize(normalMatrix * normal);
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vWorldPos = wp.xyz;
                gl_Position = projectionMatrix * viewMatrix * wp;
            }
        `,
        fragmentShader: `
            uniform vec3 uColor;
            uniform float uIntensity;
            varying vec3 vNormal;
            varying vec3 vWorldPos;
            varying vec2 vUv;
            void main() {
                vec3 viewDir = normalize(cameraPosition - vWorldPos);
                float fresnel = pow(abs(dot(normalize(vNormal), viewDir)), 1.6);
                float verticalFade = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
                float alpha = fresnel * verticalFade * uIntensity;
                gl_FragColor = vec4(uColor, alpha);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
    });
    volumetricMats.push(mat);
    const cone = new THREE.Mesh(geo, mat);
    cone.position.set(x, y, z);
    return cone;
}

function buildHoop(x, z, accentHex, metalRoughMap) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    // Backboard glass (PBR Physical)
    const boardGeo = new THREE.BoxGeometry(2.1, 1.35, 0.08);
    const boardMat = new THREE.MeshPhysicalMaterial({
        color: 0x0b1322,
        roughness: 0.12,
        metalness: 0.1,
        transmission: 0.45,
        transparent: true,
        opacity: 0.82,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08
    });
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.set(0, 3.15, -0.35);
    group.add(board);

    // Neon Emissive Outer Frame
    const frameMat = new THREE.MeshStandardMaterial({
        color: accentHex,
        emissive: accentHex,
        emissiveIntensity: 2.2,
        roughness: 0.2
    });
    const addBar = (w, h, d, bx, by, bz, mat = frameMat) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        m.position.set(bx, by, bz);
        group.add(m);
    };
    addBar(2.16, 0.05, 0.1, 0, 3.82, -0.35);
    addBar(2.16, 0.05, 0.1, 0, 2.48, -0.35);
    addBar(0.05, 1.35, 0.1, -1.06, 3.15, -0.35);
    addBar(0.05, 1.35, 0.1, 1.06, 3.15, -0.35);

    // Inner Glowing Target Square
    const sqMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xd8f6ff,
        emissiveIntensity: 2.4
    });
    addBar(0.76, 0.04, 0.06, 0, 3.35, -0.29, sqMat);
    addBar(0.76, 0.04, 0.06, 0, 2.72, -0.29, sqMat);
    addBar(0.04, 0.65, 0.06, -0.36, 3.03, -0.29, sqMat);
    addBar(0.04, 0.65, 0.06, 0.36, 3.03, -0.29, sqMat);

    // Brushed Metal Rim + Emissive Glow
    const rimGeo = new THREE.TorusGeometry(0.46, 0.038, 16, 36);
    const rimMat = new THREE.MeshStandardMaterial({
        color: 0xff2a2a,
        emissive: 0xff1e2d,
        emissiveIntensity: 1.6,
        metalness: 0.75,
        roughness: 0.25,
        roughnessMap: metalRoughMap
    });
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 2.65, 0.18);
    group.add(rim);

    // Procedural Nylon Net (Wireframe Cylinder)
    const netGeo = new THREE.CylinderGeometry(0.44, 0.28, 0.72, 14, 5, true);
    const netMat = new THREE.MeshStandardMaterial({
        color: 0xe6f2ff,
        emissive: 0x335577,
        emissiveIntensity: 0.4,
        wireframe: true,
        transparent: true,
        opacity: 0.65
    });
    const net = new THREE.Mesh(netGeo, netMat);
    net.position.set(0, 2.28, 0.18);
    group.add(net);

    // Stanchion Post
    const postMat = new THREE.MeshStandardMaterial({
        color: 0x1c2230,
        metalness: 0.85,
        roughness: 0.3,
        roughnessMap: metalRoughMap
    });
    addBar(0.18, 3.2, 0.18, 0, 1.5, -0.62, postMat);

    return group;
}

function initThreeJS() {
    if (threeInitialized) return;
    threeInitialized = true;

    const width = gameWrapper.clientWidth || 800;
    const height = gameWrapper.clientHeight || 500;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x04070e);
    scene.fog = new THREE.FogExp2(0x04070e, 0.055);

    camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 60);
    camera.position.copy(baseCamPos);
    camera.lookAt(0, 2.0, -2.5);

    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    // Lighting
    scene.add(new THREE.AmbientLight(0x283a5c, 1.1));
    const keyLight = new THREE.DirectionalLight(0xcce6ff, 1.4);
    keyLight.position.set(0, 8, 5);
    scene.add(keyLight);

    const p1Spot = new THREE.PointLight(0x00d8ff, 8, 12);
    p1Spot.position.set(-2.1, 4.5, -2.2);
    scene.add(p1Spot);

    const p2Spot = new THREE.PointLight(0xff3355, 8, 12);
    p2Spot.position.set(2.1, 4.5, -2.2);
    scene.add(p2Spot);

    // 1. PLANAR REFLECTIONS (Reflector under semi-transparent PBR Court)
    const reflectorGeo = new THREE.PlaneGeometry(12, 14);
    const reflector = new Reflector(reflectorGeo, {
        clipBias: 0.003,
        textureWidth: 512,
        textureHeight: 512,
        color: 0x6b7c99
    });
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.set(0, 0, -1.5);
    scene.add(reflector);

    // 2. PBR COURT OVERLAY
    const courtTex = createCourtTextures();
    const courtMat = new THREE.MeshPhysicalMaterial({
        map: courtTex.map,
        roughnessMap: courtTex.roughnessMap,
        roughness: 0.22,
        metalness: 0.15,
        clearcoat: 1.0,
        clearcoatRoughness: 0.12,
        transparent: true,
        opacity: 0.62
    });
    const courtMesh = new THREE.Mesh(new THREE.PlaneGeometry(12, 14), courtMat);
    courtMesh.rotation.x = -Math.PI / 2;
    courtMesh.position.set(0, 0.01, -1.5);
    scene.add(courtMesh);

    // Dark Back Wall
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x060a14, roughness: 0.85, metalness: 0.2 });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(16, 10), wallMat);
    backWall.position.set(0, 4, -5.2);
    scene.add(backWall);

    // 3. HOOPS
    const metalRough = createBrushedMetalMap();
    scene.add(buildHoop(-2.05, -3.5, 0x00e5ff, metalRough)); // Player 1 Hoop
    scene.add(buildHoop(2.05, -3.5, 0xff2a55, metalRough));  // Player 2 Hoop

    // 4. PROCEDURAL INSTANCING (Arcade Cage Bars + Emissive LED Bulbs)
    const barGeo = new THREE.CylinderGeometry(0.035, 0.035, 4.8, 8);
    const barMat = new THREE.MeshStandardMaterial({
        color: 0x1a2333,
        metalness: 0.9,
        roughness: 0.25,
        roughnessMap: metalRough
    });
    const cageCount = 24;
    const cageInstanced = new THREE.InstancedMesh(barGeo, barMat, cageCount);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < 12; i++) {
        const zPos = -4.5 + i * 0.75;
        dummy.position.set(-4.4, 2.4, zPos);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        cageInstanced.setMatrixAt(idx++, dummy.matrix);

        dummy.position.set(4.4, 2.4, zPos);
        dummy.updateMatrix();
        cageInstanced.setMatrixAt(idx++, dummy.matrix);
    }
    scene.add(cageInstanced);

    // Procedural Instanced LED Bulbs along side rails & top arch
    const ledGeo = new THREE.SphereGeometry(0.065, 8, 8);
    const ledMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 2.6
    });
    const ledCount = 84;
    ledInstancedMesh = new THREE.InstancedMesh(ledGeo, ledMat, ledCount);
    const colorCyan = new THREE.Color(0x00e5ff);
    const colorRed = new THREE.Color(0xff2a55);
    let ledIdx = 0;

    // Left & Right Floor Rail LEDs
    for (let i = 0; i < 28; i++) {
        const zPos = -4.5 + i * 0.32;
        dummy.position.set(-4.2, 0.12, zPos);
        dummy.updateMatrix();
        ledInstancedMesh.setMatrixAt(ledIdx, dummy.matrix);
        ledInstancedMesh.setColorAt(ledIdx++, colorCyan);

        dummy.position.set(4.2, 0.12, zPos);
        dummy.updateMatrix();
        ledInstancedMesh.setMatrixAt(ledIdx, dummy.matrix);
        ledInstancedMesh.setColorAt(ledIdx++, colorRed);
    }
    // Overhead Arch LEDs
    for (let i = 0; i < 28; i++) {
        const xPos = -4.2 + (i / 27) * 8.4;
        dummy.position.set(xPos, 4.65, -3.6);
        dummy.updateMatrix();
        ledInstancedMesh.setMatrixAt(ledIdx, dummy.matrix);
        ledInstancedMesh.setColorAt(ledIdx++, i < 14 ? colorCyan : colorRed);
    }
    ledInstancedMesh.instanceMatrix.needsUpdate = true;
    ledInstancedMesh.instanceColor.needsUpdate = true;
    scene.add(ledInstancedMesh);

    // 5. VOLUMETRIC LIGHT CONES + FLOATING DUST
    scene.add(createVolumetricCone(0x00d8ff, -2.05, 2.9, -3.1));
    scene.add(createVolumetricCone(0xff2a55, 2.05, 2.9, -3.1));

    const dustCount = 160;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
        dustPos[i * 3] = (Math.random() - 0.5) * 9;
        dustPos[i * 3 + 1] = Math.random() * 5;
        dustPos[i * 3 + 2] = -4.5 + Math.random() * 8;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
        color: 0xaaddff,
        size: 0.045,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false
    });
    dustParticles = new THREE.Points(dustGeo, dustMat);
    scene.add(dustParticles);

    // Shared PBR Basketball Geometry & Material
    const bballTex = createBasketballTextures();
    ballGeo = new THREE.SphereGeometry(0.24, 24, 24);
    ballMat = new THREE.MeshStandardMaterial({
        map: bballTex.map,
        bumpMap: bballTex.bumpMap,
        bumpScale: 0.025,
        roughness: 0.58,
        metalness: 0.05
    });

    // 6. POST-PROCESSING (Emissive Bloom + Color Grading)
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));

    bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.72, 0.45, 0.72);
    composer.addPass(bloomPass);

    colorGradePass = new ShaderPass(ColorGradingShader);
    composer.addPass(colorGradePass);

    composer.addPass(new OutputPass());

    // Handle responsive resize
    const handleResize = () => {
        const w = gameWrapper.clientWidth;
        const h = gameWrapper.clientHeight;
        if (!w || !h) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        composer.setSize(w, h);
        bloomPass.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);
    new ResizeObserver(handleResize).observe(gameWrapper);
}

// ==================== 3D BALL PHYSICS ====================
class Ball3D {
    constructor(owner, power) {
        this.owner = owner;
        this.power = power;
        this.isPerfect = (power >= 60 && power <= 75);
        this.scored = false;
        this.bounced = false;
        this.age = 0;

        this.hoopX = owner === 'p1' ? -2.05 : 2.05;
        this.hoopY = 2.65;
        this.hoopZ = -3.32;

        const startX = owner === 'p1' ? -2.05 : 2.05;
        const startY = 0.75;
        const startZ = 2.65;

        this.mesh = new THREE.Mesh(ballGeo, ballMat);
        this.mesh.position.set(startX, startY, startZ);
        scene.add(this.mesh);

        this.gravity = -18.0;
        const flightTime = 0.85;

        if (this.isPerfect) {
            this.vx = ((this.hoopX - startX) / flightTime) + (Math.random() - 0.5) * 0.08;
            this.vz = (this.hoopZ - startZ) / flightTime;
            this.vy = (this.hoopY - startY - 0.5 * this.gravity * flightTime * flightTime) / flightTime;
        } else if (power < 60) {
            // Short airball / front-rim brick
            const ratio = 0.65 + (power / 60) * 0.25;
            this.vx = (Math.random() - 0.5) * 0.6;
            this.vz = ((this.hoopZ - startZ) / flightTime) * ratio;
            this.vy = 8.0 + (power / 60) * 1.4;
        } else {
            // Overshoot / backboard clank
            const extra = (power - 75) / 25;
            this.vx = (Math.random() - 0.5) * 0.7;
            this.vz = ((this.hoopZ - startZ) / flightTime) * (1.08 + extra * 0.12);
            this.vy = 10.6 + extra * 1.6;
        }

        this.spinX = -9.5;
        this.spinZ = (Math.random() - 0.5) * 3.0;
    }

    update(dt) {
        this.age += dt;
        this.vy += this.gravity * dt;
        this.mesh.position.x += this.vx * dt;
        this.mesh.position.y += this.vy * dt;
        this.mesh.position.z += this.vz * dt;

        this.mesh.rotation.x += this.spinX * dt;
        this.mesh.rotation.z += this.spinZ * dt;

        const p = this.mesh.position;

        // Backboard bounce for overshots
        if (!this.isPerfect && !this.bounced && p.z <= -3.62 && p.y > 2.3 && p.y < 3.9 && Math.abs(p.x - this.hoopX) < 1.1) {
            this.bounced = true;
            this.vz = Math.abs(this.vz) * 0.55;
            this.vx += (Math.random() - 0.5) * 2.5;
            this.vy = Math.max(this.vy * 0.3, -1.0);
        }

        // Floor bounce
        if (p.y < 0.24) {
            p.y = 0.24;
            this.vy = Math.abs(this.vy) * 0.58;
            this.vx *= 0.85;
            this.vz *= 0.85;
        }

        // Score detection when falling through the rim
        if (!this.scored && this.isPerfect && this.vy < 0 &&
            Math.abs(p.x - this.hoopX) < 0.45 &&
            Math.abs(p.z - this.hoopZ) < 0.45 &&
            Math.abs(p.y - this.hoopY) < 0.35) {
            this.scored = true;
            const pointsValue = (currentTimerVal <= 10 && currentTimerVal > 0) ? 3 : 1;
            myScore += pointsValue;

            if (this.owner === 'p1') {
                update(ref(db, 'rooms/' + currentRoom), { p1Score: myScore });
            } else {
                update(ref(db, 'rooms/' + currentRoom), { p2Score: myScore });
            }
        }
    }

    dispose() {
        scene.remove(this.mesh);
    }
}

// ==================== LOBBY & FIREBASE SYNC ====================
document.getElementById('createBtn').addEventListener('click', () => {
    const code = Math.floor(1000 + Math.random() * 9000).toString();
    currentRoom = code;
    playerRole = 'p1';

    set(ref(db, 'rooms/' + code), {
        p1Score: 0,
        p2Score: 0,
        timer: 30,
        status: 'waiting',
        p1Ready: false,
        p2Ready: false
    });
    startGameUI(code);
});

document.getElementById('joinBtn').addEventListener('click', () => {
    const code = document.getElementById('roomCode').value.trim();
    if (code.length === 4) {
        currentRoom = code;
        playerRole = 'p2';
        update(ref(db, 'rooms/' + code), { status: 'active' });
        startGameUI(code);
    } else {
        alert("Please enter a valid 4-digit code.");
    }
});

function startGameUI(code) {
    lobby.style.display = 'none';
    gameArea.style.display = 'block';
    displayRoomCode.innerText = code;

    initThreeJS();

    onValue(ref(db, 'rooms/' + code), (snapshot) => {
        const data = snapshot.val();
        if (!data) return;

        p1ScoreEl.innerText = data.p1Score;
        p2ScoreEl.innerText = data.p2Score;
        timerEl.innerText = data.timer;
        currentTimerVal = data.timer;
        roomStatus = data.status;

        if (data.status === 'active') {
            rematchOverlay.style.display = 'none';
            iAmReady = false;
            readyBtn.style.display = 'block';
            readyText.innerText = '';

            if (data.timer === 30) {
                activeBalls.forEach(b => b.dispose());
                activeBalls = [];
                myScore = 0;
            }

            if (playerRole === 'p1' && !window.timerInterval) {
                startTimer();
            }
        } else if (data.status === 'finished') {
            rematchOverlay.style.display = 'flex';

            if (data.p1Score > data.p2Score) {
                winnerText.innerText = "PLAYER 1 WINS!";
                winnerText.style.color = "#00e5ff";
            } else if (data.p2Score > data.p1Score) {
                winnerText.innerText = "PLAYER 2 WINS!";
                winnerText.style.color = "#ff3355";
            } else {
                winnerText.innerText = "IT'S A TIE!";
                winnerText.style.color = "#ffffff";
            }

            const p1R = data.p1Ready || false;
            const p2R = data.p2Ready || false;

            if (iAmReady) {
                readyBtn.style.display = 'none';
                readyText.innerText = "Waiting for other player...";
            } else {
                readyBtn.style.display = 'block';
                readyText.innerText = "";
            }

            if (p1R && p2R && playerRole === 'p1') {
                update(ref(db, 'rooms/' + currentRoom), {
                    p1Score: 0,
                    p2Score: 0,
                    timer: 30,
                    p1Ready: false,
                    p2Ready: false,
                    status: 'active'
                });
            }
        }
    });

    if (!window.gameLoopRunning) {
        window.gameLoopRunning = true;
        lastFrameTime = performance.now();
        requestAnimationFrame(animate);
    }
}

readyBtn.addEventListener('click', () => {
    iAmReady = true;
    readyBtn.style.display = 'none';
    readyText.innerText = "Waiting for other player...";

    if (playerRole === 'p1') {
        update(ref(db, 'rooms/' + currentRoom), { p1Ready: true });
    } else {
        update(ref(db, 'rooms/' + currentRoom), { p2Ready: true });
    }
});

function startTimer() {
    window.timerInterval = setInterval(() => {
        if (currentTimerVal > 0) {
            update(ref(db, 'rooms/' + currentRoom), { timer: currentTimerVal - 1 });
        } else {
            clearInterval(window.timerInterval);
            window.timerInterval = null;
            update(ref(db, 'rooms/' + currentRoom), { status: 'finished' });
        }
    }, 1000);
}

// ==================== INPUT HANDLING ====================
function shootBall(e) {
    if (e.cancelable) e.preventDefault();
    if (roomStatus !== 'active' || currentTimerVal <= 0) return;

    const now = Date.now();
    if (now - lastShotTime < 400) return;
    lastShotTime = now;

    activeBalls.push(new Ball3D(playerRole, powerValue));
}

canvas.addEventListener('mousedown', shootBall);
canvas.addEventListener('touchstart', shootBall, { passive: false });

// ==================== MAIN RENDER LOOP ====================
let lastFrameTime = performance.now();

function animate(now) {
    requestAnimationFrame(animate);

    const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
    lastFrameTime = now;
    const elapsed = now * 0.001;

    const isWaitingForP2 = (roomStatus === 'waiting');
    const isFrenzy = (roomStatus === 'active' && currentTimerVal <= 10 && currentTimerVal > 0);

    // Update Power Bar
    if (roomStatus === 'active' && currentTimerVal > 0) {
        powerValue += powerDir * powerSpeedPerSec * dt;
        if (powerValue >= 100) {
            powerValue = 100;
            powerDir = -1;
        } else if (powerValue <= 0) {
            powerValue = 0;
            powerDir = 1;
        }
    }
    powerCursorEl.style.left = `${powerValue}%`;

    // Update HUD Status Text
    if (isFrenzy) {
        statusTextEl.innerText = "3-POINT FRENZY! EVERY SHOT = 3 PTS!";
        statusTextEl.classList.add('frenzy');
    } else {
        statusTextEl.classList.remove('frenzy');
        statusTextEl.innerText = isWaitingForP2
            ? "Waiting for Player 2 to join..."
            : `${playerRole ? playerRole.toUpperCase() : ''} - Tap when the bar hits GREEN!`;
    }

    // 3D Camera Screen Shake + Dynamic Color Grading / Bloom in Last 10s
    if (isFrenzy) {
        const shake = 0.09;
        camera.position.set(
            baseCamPos.x + (Math.random() - 0.5) * shake,
            baseCamPos.y + (Math.random() - 0.5) * shake,
            baseCamPos.z
        );
        colorGradePass.uniforms.uFrenzy.value = 0.55 + Math.sin(elapsed * 12) * 0.25;
        bloomPass.strength = 0.95 + Math.sin(elapsed * 10) * 0.15;
    } else {
        camera.position.lerp(baseCamPos, 0.15);
        colorGradePass.uniforms.uFrenzy.value = THREE.MathUtils.lerp(colorGradePass.uniforms.uFrenzy.value, 0.0, 0.08);
        bloomPass.strength = THREE.MathUtils.lerp(bloomPass.strength, 0.72, 0.08);
    }
    camera.lookAt(0, 2.0, -2.5);

    // Subtle volumetric beam pulse & drifting dust
    volumetricMats.forEach((m, i) => {
        m.uniforms.uIntensity.value = (isFrenzy ? 0.44 : 0.30) + Math.sin(elapsed * 2.2 + i) * 0.04;
    });
    if (dustParticles) {
        dustParticles.rotation.y = elapsed * 0.03;
    }

    // Update 3D Basketballs (remove after 3.2s to keep performance locked)
    for (let i = activeBalls.length - 1; i >= 0; i--) {
        activeBalls[i].update(dt);
        if (activeBalls[i].age > 3.2) {
            activeBalls[i].dispose();
            activeBalls.splice(i, 1);
        }
    }

    composer.render();
}
