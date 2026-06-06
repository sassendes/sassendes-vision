import { HandLandmarker, FaceLandmarker, PoseLandmarker, FilesetResolver } from './lib/vision_bundle.mjs'
import * as THREE from './lib/three.module.js'

const video = document.getElementById('cam')
const overlay = document.getElementById('overlay')
const octx = overlay.getContext('2d')
const sceneCanvas = document.getElementById('scene')
const gate = document.getElementById('gate')
const loading = document.getElementById('loading')
const fpsEl = document.getElementById('fps')
const handCountEl = document.getElementById('handCount')

document.getElementById('tbMin').addEventListener('click', () => window.app.window.minimize())
document.getElementById('tbMax').addEventListener('click', () => window.app.window.maximize())
document.getElementById('tbClose').addEventListener('click', () => window.app.window.close())
document.getElementById('ossLink').addEventListener('click', e => { e.preventDefault(); window.app.openUrl('https://github.com/sassendes') })

let mode = 'skeleton'
document.querySelectorAll('.mode').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mode').forEach(b => b.classList.remove('active'))
    btn.classList.add('active')
    mode = btn.dataset.mode
    const is3d = mode === 'cube' || mode === 'volume'
    cube.visible = mode === 'cube'
    volumeGroup.visible = mode === 'volume'
    starfield.visible = is3d
    nebula.visible = is3d
    document.body.classList.toggle('space', is3d)
    applyViewport()
  })
})

const HAND_CONN = [
  [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],
  [5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],
  [13,17],[17,18],[18,19],[19,20],[0,17],
]
const POSE_CONN = [
  [11,12],[11,13],[13,15],[12,14],[14,16],
  [11,23],[12,24],[23,24],
  [23,25],[25,27],[24,26],[26,28],
  [15,17],[15,19],[15,21],[16,18],[16,20],[16,22],
  [27,29],[27,31],[28,30],[28,32],
]

const renderer = new THREE.WebGLRenderer({ canvas: sceneCanvas, alpha: true, antialias: true })
renderer.setPixelRatio(window.devicePixelRatio)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200)
camera.position.z = 5

const starGeo = new THREE.BufferGeometry()
const starCount = 1600
const sp = new Float32Array(starCount * 3)
for (let i = 0; i < starCount; i++) {
  sp[i*3] = (Math.random()-0.5)*130
  sp[i*3+1] = (Math.random()-0.5)*130
  sp[i*3+2] = (Math.random()-0.5)*130 - 20
}
starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3))
const starfield = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x9fd8ff, size: 0.2, transparent: true, opacity: 0.85 }))
starfield.visible = false
scene.add(starfield)

const nebula = new THREE.Mesh(
  new THREE.SphereGeometry(70, 32, 32),
  new THREE.MeshBasicMaterial({ color: 0x0a1030, side: THREE.BackSide, transparent: true, opacity: 0.6 })
)
nebula.visible = false
scene.add(nebula)

const keyLight = new THREE.PointLight(0x38e8ff, 2.6, 60)
keyLight.position.set(4, 4, 6)
scene.add(keyLight)
const fillLight = new THREE.PointLight(0x8b6cff, 2, 60)
fillLight.position.set(-5, -2, 4)
scene.add(fillLight)
scene.add(new THREE.AmbientLight(0x223044, 0.6))

const cube = new THREE.Mesh(
  new THREE.BoxGeometry(1.6,1.6,1.6),
  new THREE.MeshStandardMaterial({ color: 0x0e1422, metalness: 0.7, roughness: 0.2, emissive: 0x0a2030 })
)
cube.add(new THREE.LineSegments(new THREE.EdgesGeometry(cube.geometry), new THREE.LineBasicMaterial({ color: 0x38e8ff })))
cube.visible = false
scene.add(cube)

const volumeGroup = new THREE.Group()
const bars = []
for (let i = 0; i < 16; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.16,1,0.16), new THREE.MeshStandardMaterial({ color: 0x38e8ff, emissive: 0x123040, metalness: 0.4, roughness: 0.3 }))
  m.position.x = (i-7.5)*0.3
  volumeGroup.add(m); bars.push(m)
}
volumeGroup.visible = false
scene.add(volumeGroup)

function applyViewport() {
  const w = window.innerWidth, h = window.innerHeight - 44
  const is3d = mode === 'cube' || mode === 'volume'
  if (is3d) {
    const halfW = w - Math.floor(w / 2)
    renderer.setViewport(Math.floor(w / 2), 0, halfW, h)
    renderer.setScissor(Math.floor(w / 2), 0, halfW, h)
    renderer.setScissorTest(true)
    camera.aspect = halfW / h
  } else {
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, w, h)
    camera.aspect = w / h
  }
  camera.updateProjectionMatrix()
}

// object-fit: cover crops the video, but mediapipe gives coords for the full
// frame. this works out the real on-screen offset/scale so the skeleton lands
// on you instead of floating off somewhere.
let camMap = { ox: 0, oy: 0, dw: 1, dh: 1 }
function syncCanvas() {
  const r = overlay.getBoundingClientRect()
  const bw = Math.round(r.width), bh = Math.round(r.height)
  if (overlay.width !== bw || overlay.height !== bh) { overlay.width = bw; overlay.height = bh }
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720
  const scale = Math.max(bw / vw, bh / vh)
  const dw = vw * scale, dh = vh * scale
  camMap = { ox: (bw - dw) / 2, oy: (bh - dh) / 2, dw, dh }
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight - 44
  sceneCanvas.width = w; sceneCanvas.height = h
  renderer.setSize(w, h, false)
  syncCanvas()
  applyViewport()
}
window.addEventListener('resize', resize)
resize()

let handLandmarker = null, faceLandmarker = null, poseLandmarker = null
async function initModels() {
  const fileset = await FilesetResolver.forVisionTasks('./wasm')
  handLandmarker = await HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: './models/hand_landmarker.task', delegate: 'GPU' },
    runningMode: 'VIDEO', numHands: 2,
  })
  poseLandmarker = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: './models/pose_landmarker_lite.task', delegate: 'GPU' },
    runningMode: 'VIDEO', numPoses: 1,
  })
  faceLandmarker = await FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: './models/face_landmarker.task', delegate: 'GPU' },
    runningMode: 'VIDEO', numFaces: 1,
  })
}

document.getElementById('startBtn').addEventListener('click', async () => {
  loading.classList.add('show')
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720, frameRate: { ideal: 60 } } })
    video.srcObject = stream
    await video.play()
    await initModels()
    gate.classList.add('hidden')
    loading.classList.remove('show')
    requestAnimationFrame(loop)
  } catch (e) {
    loading.classList.remove('show')
    alert('Startup failed: ' + (e && e.message ? e.message : e))
    console.error(e)
  }
})

let lastTime = performance.now()
let frames = 0, fpsTimer = 0
let frameNo = 0
let lastFace = null, lastPose = null

function dist(a,b){ return Math.hypot(a.x-b.x, a.y-b.y) }
function px(p){ return { x: camMap.ox + (1 - p.x) * camMap.dw, y: camMap.oy + p.y * camMap.dh } }
function lerp(a,b,t){ return a+(b-a)*t }

function loop(now) {
  const dt = now - lastTime
  lastTime = now
  frames++; fpsTimer += dt
  if (fpsTimer >= 500) { fpsEl.textContent = Math.round(frames/(fpsTimer/1000)); frames = 0; fpsTimer = 0 }
  frameNo++

  syncCanvas()
  const w = overlay.width, h = overlay.height
  octx.clearRect(0,0,w,h)

  let hands = []
  if (handLandmarker && video.readyState >= 2) {
    hands = handLandmarker.detectForVideo(video, now)?.landmarks || []
  }
  handCountEl.textContent = hands.length

  // hands run every frame since they drive everything. pose and face are
  // heavier, so stagger them and reuse the last result in between to keep fps up.
  if (mode === 'skeleton') {
    if (frameNo % 2 === 0 && poseLandmarker && video.readyState >= 2) {
      lastPose = poseLandmarker.detectForVideo(video, now)?.landmarks?.[0] || null
    }
    if (frameNo % 3 === 0 && faceLandmarker && video.readyState >= 2) {
      lastFace = faceLandmarker.detectForVideo(video, now + 1)?.faceLandmarks?.[0] || null
    }
    if (lastPose) drawPose(lastPose, w, h)
    if (lastFace) drawFace(lastFace, w, h)
    for (const lm of hands) drawHand(lm, w, h)
  }

  if (mode === 'cube' || mode === 'volume') {
    for (const lm of hands) drawHand(lm, w, h)
  }
  if (mode === 'cube') updateCube(hands)
  if (mode === 'volume') updateVolume(hands, w, h)

  if (starfield.visible) { starfield.rotation.y += 0.0004; starfield.rotation.x += 0.0002 }
  renderer.render(scene, camera)
  requestAnimationFrame(loop)
}

function glowLine(p1, p2, color, width, blur) {
  octx.strokeStyle = color; octx.lineWidth = width
  octx.shadowColor = color; octx.shadowBlur = blur
  octx.beginPath(); octx.moveTo(p1.x, p1.y); octx.lineTo(p2.x, p2.y); octx.stroke()
}

function drawPose(lm, w, h) {
  for (const [a,b] of POSE_CONN) {
    if (!lm[a] || !lm[b]) continue
    if ((lm[a].visibility ?? 1) < 0.4 || (lm[b].visibility ?? 1) < 0.4) continue
    glowLine(px(lm[a]), px(lm[b]), 'rgba(120,200,255,0.85)', 4, 12)
  }
  octx.shadowBlur = 0
  for (let i = 11; i < lm.length; i++) {
    if ((lm[i].visibility ?? 1) < 0.4) continue
    const p = px(lm[i])
    octx.beginPath(); octx.arc(p.x, p.y, 5, 0, Math.PI*2)
    octx.fillStyle = '#7ce0ff'; octx.shadowColor = '#7ce0ff'; octx.shadowBlur = 10; octx.fill()
  }
  octx.shadowBlur = 0
}

function drawHand(lm, w, h) {
  for (const [a,b] of HAND_CONN) {
    const p1 = px(lm[a]), p2 = px(lm[b])
    const g = octx.createLinearGradient(p1.x,p1.y,p2.x,p2.y)
    g.addColorStop(0,'rgba(56,232,255,0.95)'); g.addColorStop(1,'rgba(139,108,255,0.95)')
    octx.strokeStyle = g; octx.lineWidth = 3; octx.shadowColor = 'rgba(56,232,255,0.8)'; octx.shadowBlur = 10
    octx.beginPath(); octx.moveTo(p1.x,p1.y); octx.lineTo(p2.x,p2.y); octx.stroke()
  }
  octx.shadowBlur = 0
  for (let i = 0; i < lm.length; i++) {
    const p = px(lm[i])
    const tip = [4,8,12,16,20].includes(i)
    octx.beginPath(); octx.arc(p.x,p.y, tip?7:4, 0, Math.PI*2)
    octx.fillStyle = tip ? '#38e8ff' : 'rgba(255,255,255,0.85)'
    octx.shadowColor = '#38e8ff'; octx.shadowBlur = tip?14:6; octx.fill()
  }
  octx.shadowBlur = 0
}

const FACE_OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
const LIPS_OUTER = [61,146,91,181,84,17,314,405,321,375,291,409,270,269,267,0,37,39,40,185]
const LIPS_INNER = [78,95,88,178,87,14,317,402,318,324,308,415,310,311,312,13,82,81,80,191]
const LEFT_EYE = [33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246]
const RIGHT_EYE = [362,382,381,380,374,373,390,249,263,466,388,387,386,385,384,398]
const LEFT_BROW = [70,63,105,66,107]
const RIGHT_BROW = [336,296,334,293,300]

function loopPath(f, idx, w, h, color, width, close) {
  octx.strokeStyle = color; octx.lineWidth = width; octx.shadowColor = color; octx.shadowBlur = 8
  octx.beginPath()
  for (let i = 0; i < idx.length; i++) {
    const p = px(f[idx[i]])
    i === 0 ? octx.moveTo(p.x,p.y) : octx.lineTo(p.x,p.y)
  }
  if (close) octx.closePath()
  octx.stroke(); octx.shadowBlur = 0
}

function drawFace(f, w, h) {
  loopPath(f, FACE_OVAL, w, h, 'rgba(56,232,255,0.7)', 2, true)
  loopPath(f, LIPS_OUTER, w, h, 'rgba(255,90,140,0.95)', 2.5, true)
  loopPath(f, LIPS_INNER, w, h, 'rgba(255,140,180,0.85)', 1.5, true)
  loopPath(f, LEFT_EYE, w, h, 'rgba(120,230,255,0.95)', 2, true)
  loopPath(f, RIGHT_EYE, w, h, 'rgba(120,230,255,0.95)', 2, true)
  loopPath(f, LEFT_BROW, w, h, 'rgba(180,160,255,0.85)', 2, false)
  loopPath(f, RIGHT_BROW, w, h, 'rgba(180,160,255,0.85)', 2, false)
}

function updateCube(hands) {
  if (hands.length === 0) {
    cube.rotation.x += 0.004; cube.rotation.y += 0.006
    cube.scale.setScalar(lerp(cube.scale.x, 1, 0.1)); return
  }
  const lm = hands[0]
  const grabbed = dist(lm[4], lm[8]) < 0.06
  const cx = (1-lm[9].x)*2-1, cy = -(lm[9].y*2-1)
  if (grabbed) {
    cube.position.x = lerp(cube.position.x, cx*3, 0.3)
    cube.position.y = lerp(cube.position.y, cy*2.4, 0.3)
    cube.scale.setScalar(lerp(cube.scale.x, 1.25, 0.2))
    cube.material.emissive.setHex(0x1a5070)
  } else {
    cube.rotation.y = lerp(cube.rotation.y, cx*3, 0.15)
    cube.rotation.x = lerp(cube.rotation.x, cy*3, 0.15)
    cube.scale.setScalar(lerp(cube.scale.x, 1, 0.15))
    cube.material.emissive.setHex(0x0a2030)
  }
}

let volSmooth = 0.3
function updateVolume(hands, w, h) {
  let level = volSmooth
  if (hands.length >= 2) level = Math.min(1, Math.max(0, (dist(hands[0][8], hands[1][8]) - 0.05) * 1.5))
  else if (hands.length === 1) level = Math.min(1, dist(hands[0][4], hands[0][8]) * 4)
  volSmooth = lerp(volSmooth, level, 0.2)
  window.app.setVolume(volSmooth * 100)
  volumeGroup.rotation.y += 0.004
  for (let i = 0; i < bars.length; i++) {
    const center = 1 - Math.abs(i-7.5)/8
    const target = 0.3 + volSmooth*(3+center*4)*(0.6 + Math.sin(performance.now()*0.004+i)*0.4)
    bars[i].scale.y = lerp(bars[i].scale.y, target, 0.25)
    const hue = 0.55 - volSmooth*0.18
    bars[i].material.color.setHSL(hue, 0.9, 0.55)
    bars[i].material.emissive.setHSL(hue, 0.9, 0.2)
  }
  octx.save()
  octx.font = '700 70px Sora, sans-serif'; octx.fillStyle = 'rgba(56,232,255,0.95)'; octx.textAlign = 'center'
  octx.shadowColor = 'rgba(56,232,255,0.8)'; octx.shadowBlur = 26
  octx.fillText(Math.round(volSmooth*100) + '%', w/2, h-70)
  octx.restore()
}
