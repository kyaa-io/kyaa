import { REWARD_ICON_SRC } from "@/components/fan-ui/reward-icon";
import styles from "./ad-reward-motion.module.css";

// 코인 5개가 눌린 자리에서 부채꼴로 튀어 올랐다가 각자 다른 포물선으로 광고 카드의 보상 배지 동전에 빨려 든다.
// 코인은 50ms 간격으로 출발해 160ms 오르고 240ms 모인다(전체 600ms = --motion-reward). 첫 코인이 닿으면 배지가 '받음'으로 바뀌고 --motion-slow 동안 한 번 커졌다 돌아온다.
const COINS = 5;
export const BURST_MS = 160;
export const GATHER_MS = 240;
export const STAGGER_MS = 50;
export const TOTAL_MS = BURST_MS + GATHER_MS + STAGGER_MS * (COINS - 1);
// 위로 펼치는 각도(화면 좌표, -90°가 정위), 반지름 배율, 모일 때 솟는 높이(코인 지름 배수). 코인마다 달라 궤적이 겹치지 않는다.
const FAN_DEG = [-155, -122, -90, -58, -25];
const REACH = [1, 0.84, 1.12, 0.9, 1.04];
const LIFT = [1.6, 2.4, 1.1, 2, 2.8];

type Point = { x: number; y: number };
export type CoinPlan = { size: number; coins: { delay: number; burst: Point; control: Point }[] };

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** 화면 폭에 비례한 코인 지름: 390 → 22px, 1440 → 35px(모바일 20~24, 데스크톱 28~36). */
export const coinSize = (viewportWidth: number) => Math.round(clamp(17 + viewportWidth / 80, 20, 36));

/** 코인마다 튀어 오를 자리와 모일 때의 포물선 꼭짓점을 정한다. 좌표는 화면 픽셀(y 아래로). `ceiling`은 코인이 넘지 않을 위 끝(광고 카드 윗변). */
export function planCoins(start: Point, target: Point, viewport: { width: number; height: number }, ceiling = 0): CoinPlan {
  const size = coinSize(viewport.width);
  const roof = ceiling + size / 2;
  const radius = size * 2.8;
  const coins = FAN_DEG.map((deg, index) => {
    const angle = (deg * Math.PI) / 180;
    const burst = {
      x: clamp(start.x + Math.cos(angle) * radius * REACH[index]!, size / 2, viewport.width - size / 2),
      y: clamp(start.y + Math.sin(angle) * radius * REACH[index]!, roof, viewport.height - size / 2),
    };
    const control = { x: burst.x + (target.x - burst.x) * 0.35, y: Math.max(roof, Math.min(burst.y, target.y) - size * LIFT[index]!) };
    return { burst, control };
  });
  // 배지에 가까운 코인부터 출발한다. 먼 코인이 가까운 코인들을 가로질러 겹치지 않는다.
  const order = coins.map((coin, index) => ({ index, distance: Math.hypot(coin.burst.x - target.x, coin.burst.y - target.y) })).sort((a, b) => a.distance - b.distance);
  return { size, coins: coins.map((coin, index) => ({ ...coin, delay: order.findIndex(entry => entry.index === index) * STAGGER_MS })) };
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeIn = (t: number) => 1 - Math.cos((t * Math.PI) / 2);

/** 코인 하나의 `elapsed` 시점 위치·크기·불투명도. 아직 출발 전이거나 이미 닿았으면 null. */
export function coinAt(plan: CoinPlan, index: number, start: Point, target: Point, targetSize: number, elapsed: number) {
  const { delay, burst, control } = plan.coins[index]!;
  const local = elapsed - delay;
  if (local < 0 || local >= BURST_MS + GATHER_MS) return null;
  if (local < BURST_MS) {
    const t = easeOut(local / BURST_MS);
    return { x: start.x + (burst.x - start.x) * t, y: start.y + (burst.y - start.y) * t, size: plan.size * (0.45 + 0.55 * t), opacity: 1, progress: local / (BURST_MS + GATHER_MS) };
  }
  const g = (local - BURST_MS) / GATHER_MS;
  const t = easeIn(g);
  const u = 1 - t;
  return {
    x: u * u * burst.x + 2 * u * t * control.x + t * t * target.x,
    y: u * u * burst.y + 2 * u * t * control.y + t * t * target.y,
    // 배지에 다가가는 만큼 배지 동전 크기로 줄어, 겹치는 순간에는 같은 크기다.
    size: plan.size + (targetSize - plan.size) * t,
    // 배지 동전 크기로 줄어든 마지막 10%에만 사라진다. 그 전까지는 윤곽이 그대로 보인다.
    opacity: g < 0.9 ? 1 : (1 - g) / 0.1,
    progress: local / (BURST_MS + GATHER_MS),
  };
}

/** 동전 앞면: 짙은 동전 잉크 외곽선 → 얇은 흰 테두리 → 마일리지 동전 그림. 노란·흰 바탕 어디서나 동전 가장자리가 보인다. */
function faceCanvas(coin: HTMLImageElement, ink: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  context.fillStyle = ink;
  context.beginPath();
  context.arc(128, 128, 128, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#fff";
  context.beginPath();
  context.arc(128, 128, 116, 0, Math.PI * 2);
  context.fill();
  const inset = 24;
  // 원기둥 윗면의 UV는 그림을 시계 방향으로 90° 돌려 붙인다. 미리 반대로 돌려 M이 바로 선다.
  context.translate(128, 128);
  context.rotate(-Math.PI / 2);
  context.drawImage(coin, inset - 128, inset - 128, 256 - inset * 2, 256 - inset * 2);
  return canvas;
}

/** 동전 아래 부드러운 접촉 그림자(검정, 가운데 22% → 가장자리 0). */
function shadowCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(0,0,0,.22)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return canvas;
}

/** `origin`은 눌린 화면 좌표다. 키보드로 눌렀거나 카드 밖이면 카드 가운데에서 시작한다. `onArrive`는 첫 코인이 배지 동전에 닿을 때 한 번 불린다. */
export async function showReward(origin: Point | null, anchor: HTMLAnchorElement, onArrive?: () => void) {
  const box = anchor.getBoundingClientRect();
  const width = innerWidth;
  const height = innerHeight;
  const left = Math.max(0, box.left);
  const top = Math.max(0, box.top);
  const right = Math.min(width, box.right);
  const bottom = Math.min(height, box.bottom);
  if (right <= left || bottom <= top) return;
  const inside = (p: Point) => p.x >= left && p.x <= right && p.y >= top && p.y <= bottom;
  const start = origin && inside(origin) ? origin : { x: (left + right) / 2, y: (top + bottom) / 2 };
  const badge = anchor.querySelector<HTMLElement>("[data-earn-badge]");
  // 도착점은 배지의 동전 그림이다. 코인은 그 크기로 줄며 동전 속으로 사라진다.
  // 첫 코인이 닿으면 글자가 '+N 받음'으로 바뀌며 배지 폭이 달라지므로 매 프레임 다시 읽는다.
  const aim = () => {
    const icon = anchor.querySelector("[data-earn-badge] img")?.getBoundingClientRect();
    return icon ? { target: { x: icon.left + icon.width / 2, y: icon.top + icon.height / 2 }, size: Math.max(12, icon.width) } : { target: { x: right - 24, y: top + 24 }, size: 16 };
  };
  const plan = planCoins(start, aim().target, { width, height }, top);

  const THREE = await import("three");
  const coin = new Image();
  coin.src = REWARD_ICON_SRC.point;
  await coin.decode();
  const tokens = getComputedStyle(document.documentElement);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  const face = new THREE.CanvasTexture(faceCanvas(coin, tokens.getPropertyValue("--color-coin-ink").trim() || "#4a3500"));
  face.colorSpace = THREE.SRGBColorSpace;
  face.anisotropy = 4;
  const shade = new THREE.CanvasTexture(shadowCanvas());
  // 옆면은 디자인 토큰 동전색을 한 단계 어둡게 해 두께가 보이게 한다.
  const edgeColor = new THREE.Color(tokens.getPropertyValue("--color-coin").trim() || "#ffc83d").convertSRGBToLinear().multiplyScalar(0.45);
  const geometry = new THREE.CylinderGeometry(0.5, 0.5, 0.1, 40);
  const faceMaterial = new THREE.MeshBasicMaterial({ map: face, transparent: true });
  const edgeMaterial = new THREE.MeshBasicMaterial({ color: edgeColor, transparent: true });
  const shadowMaterial = new THREE.SpriteMaterial({ map: shade, transparent: true, depthWrite: false });
  try {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height);
    const canvas = renderer.domElement;
    canvas.className = styles.scene;
    canvas.setAttribute("aria-hidden", "true");
    document.body.append(canvas);
    try {
      // 카메라는 화면 픽셀 1:1이다. 아래는 y가 위로 자라므로 화면 좌표의 y를 뒤집어 넣는다.
      const camera = new THREE.OrthographicCamera(0, width, height, 0, 1, 400);
      camera.position.z = 200;
      const scene = new THREE.Scene();
      const coins = plan.coins.map((_, index) => {
        // 원기둥을 눕혀 앞면이 화면을 보게 한다. 흔들림(y축 기울기)에 옆면 두께가 드러난다.
        const body = new THREE.Mesh(geometry, [edgeMaterial.clone(), faceMaterial.clone(), faceMaterial.clone()]);
        body.rotation.x = Math.PI / 2;
        const holder = new THREE.Group();
        holder.add(body);
        const shadow = new THREE.Sprite(shadowMaterial.clone());
        shadow.renderOrder = -1;
        holder.visible = shadow.visible = false;
        scene.add(shadow, holder);
        return { holder, body, shadow, phase: index * 0.9 };
      });
      let badgePulsed = false;
      const startedAt = performance.now();
      await new Promise<void>(resolve => {
        function frame(now: number) {
          const elapsed = now - startedAt;
          const { target, size } = aim();
          let landed = elapsed >= BURST_MS + GATHER_MS;
          coins.forEach(({ holder, body, shadow, phase }, index) => {
            const state = coinAt(plan, index, start, target, size, elapsed);
            // 모이는 중인 코인이 배지 동전과 겹치기 시작하면 도착이다. 그 코인은 바로 사라져 배지 동전 하나만 남는다.
            const arrived = state !== null && elapsed - plan.coins[index]!.delay > BURST_MS && Math.hypot(state.x - target.x, state.y - target.y) < (state.size + size) / 2;
            if (arrived) landed = true;
            holder.visible = shadow.visible = state !== null && !arrived;
            if (!state || arrived) return;
            holder.position.set(state.x, height - state.y, 0);
            holder.scale.setScalar(state.size);
            // 날아가는 동안 좌우로 한 번 반 기울었다 돌아온다(옆으로 완전히 눕지는 않는다).
            holder.rotation.set(0, 0.85 * Math.sin(Math.PI * 3 * state.progress + phase), 0.18 * Math.sin(phase));
            shadow.position.set(state.x, height - state.y - state.size * 0.18, -50);
            shadow.scale.setScalar(state.size * 1.25);
            (body.material as InstanceType<typeof THREE.MeshBasicMaterial>[]).forEach(material => { material.opacity = state.opacity; });
            shadow.material.opacity = state.opacity;
          });
          if (!badgePulsed && landed) {
            badgePulsed = true;
            onArrive?.();
            badge?.animate([{ transform: "scale(1)" }, { transform: "scale(1.16)" }, { transform: "scale(1)" }], { duration: parseFloat(tokens.getPropertyValue("--motion-slow")), easing: tokens.getPropertyValue("--motion-easing").trim() });
          }
          renderer.render(scene, camera);
          if (elapsed < TOTAL_MS) requestAnimationFrame(frame);
          else resolve();
        }
        frame(startedAt);
      });
      coins.forEach(({ body, shadow }) => {
        (body.material as InstanceType<typeof THREE.MeshBasicMaterial>[]).forEach(material => material.dispose());
        shadow.material.dispose();
      });
    } finally {
      canvas.remove();
    }
  } finally {
    geometry.dispose();
    faceMaterial.dispose();
    edgeMaterial.dispose();
    shadowMaterial.dispose();
    face.dispose();
    shade.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
