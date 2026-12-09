import { REWARD_ICON_SRC } from "@/components/fan-ui/reward-icon";
import styles from "./ad-reward-motion.module.css";

// 코인 5개가 눌린 자리에서 튀어 올라 광고 카드의 보상 배지로 모인다. 전체 600ms(= --motion-reward), 코인은 40ms 간격으로 출발해 각자 440ms 날고, 닿으면 배지가 --motion-slow 동안 한 번 커졌다 돌아온다.
const COINS = 5;
const FLIGHT_MS = 440;
const STAGGER_MS = 40;
const TOTAL_MS = FLIGHT_MS + STAGGER_MS * (COINS - 1);
const COIN_PX = 28;

type Point = { x: number; y: number };

const smooth = (t: number) => t * t * (3 - 2 * t);

/** `origin`은 눌린 화면 좌표다. 키보드로 눌렀거나 카드 밖이면 카드 가운데에서 시작한다. */
export async function showReward(origin: Point | null, anchor: HTMLAnchorElement) {
  const box = anchor.getBoundingClientRect();
  // 카드 중 지금 화면에 보이는 부분만 덮는다. 캔버스는 투명하고 코인은 이 안에서만 움직인다.
  const left = Math.max(0, box.left);
  const top = Math.max(0, box.top);
  const width = Math.min(innerWidth, box.right) - left;
  const height = Math.min(innerHeight, box.bottom) - top;
  if (width <= 0 || height <= 0) return;
  const inside = (p: Point) => p.x >= left && p.x <= left + width && p.y >= top && p.y <= top + height;
  const start = origin && inside(origin) ? origin : { x: left + width / 2, y: top + height / 2 };
  const badge = anchor.querySelector<HTMLElement>("[data-earn-badge]");
  const badgeBox = badge?.getBoundingClientRect();
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  const target = badgeBox
    ? { x: clamp(badgeBox.left - left > left + width - badgeBox.right ? badgeBox.left - COIN_PX / 2 : badgeBox.right + COIN_PX / 2, left, left + width), y: clamp(badgeBox.top + badgeBox.height / 2, top, top + height) }
    : { x: left + COIN_PX, y: top + COIN_PX };

  const THREE = await import("three");
  const coin = new Image(COIN_PX, COIN_PX);
  coin.src = REWARD_ICON_SRC.point;
  await coin.decode();
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  const texture = new THREE.Texture(coin);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
  try {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height);
    const canvas = renderer.domElement;
    canvas.className = styles.scene;
    canvas.style.left = left + "px";
    canvas.style.top = top + "px";
    canvas.setAttribute("aria-hidden", "true");
    document.body.append(canvas);
    try {
      // 카메라는 화면 픽셀 1:1이다. 아래는 y가 위로 자라므로 화면 좌표의 y를 뒤집어 넣는다.
      const camera = new THREE.OrthographicCamera(0, width, height, 0, 0.1, 10);
      camera.position.z = 2;
      const scene = new THREE.Scene();
      const local = (p: Point) => ({ x: p.x - left, y: height - (p.y - top) });
      const side = badgeBox && target.x < badgeBox.left ? -1 : 1;
      const from = local({ x: target.x + side * clamp((start.x - target.x) * side, 0, 112), y: clamp(start.y, target.y, target.y + 64) });
      const to = local(target);
      const mid = Math.min(height - COIN_PX, Math.max(from.y, to.y) + 48);
      const coins = Array.from({ length: COINS }, (_, index) => {
        const sprite = new THREE.Sprite(material.clone());
        sprite.visible = false;
        scene.add(sprite);
        // 가운데 코인이 가장 높이 오르고 양옆 코인은 좌우로 벌어졌다가 모인다.
        const spread = (index - (COINS - 1) / 2) * 34;
        return { sprite, delay: index * STAGGER_MS, control: { x: to.x + side * Math.max(0, (from.x + spread - to.x) * side), y: mid + (index % 2) * 18 } };
      });
      let badgePulsed = false;
      const startedAt = performance.now();
      await new Promise<void>(resolve => {
        function frame(now: number) {
          const elapsed = now - startedAt;
          coins.forEach(({ sprite, delay, control }) => {
            const raw = Math.min(1, Math.max(0, (elapsed - delay) / FLIGHT_MS));
            const t = smooth(raw);
            const u = 1 - t;
            sprite.visible = raw > 0 && raw < 1;
            sprite.position.set(u * u * from.x + 2 * u * t * control.x + t * t * to.x, u * u * from.y + 2 * u * t * control.y + t * t * to.y, 0);
            // 나올 때 살짝 커졌다가 배지에 닿을수록 작아진다.
            sprite.scale.setScalar(COIN_PX * (0.6 + 0.5 * Math.sin(Math.PI * Math.min(1, raw * 1.4)) + 0.2 * (1 - raw)));
            sprite.material.opacity = raw < 0.85 ? 1 : (1 - raw) / 0.15;
          });
          if (!badgePulsed && elapsed >= FLIGHT_MS) {
            badgePulsed = true;
            const tokens = getComputedStyle(document.documentElement);
            badge?.animate([{ transform: "scale(1)" }, { transform: "scale(1.16)" }, { transform: "scale(1)" }], { duration: parseFloat(tokens.getPropertyValue("--motion-slow")), easing: tokens.getPropertyValue("--motion-easing").trim() });
          }
          renderer.render(scene, camera);
          if (elapsed < TOTAL_MS) requestAnimationFrame(frame);
          else resolve();
        }
        frame(startedAt);
      });
      coins.forEach(({ sprite }) => sprite.material.dispose());
    } finally {
      canvas.remove();
    }
  } finally {
    material.dispose();
    texture.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
