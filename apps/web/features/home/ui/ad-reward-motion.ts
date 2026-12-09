import { REWARD_ICON_SRC } from "@/components/fan-ui/reward-icon";
import styles from "./ad-reward-motion.module.css";

export async function showReward(points: number, reduced: boolean, anchor: HTMLAnchorElement) {
  const box = anchor.getBoundingClientRect();
  const group = document.createElement("div");
  group.setAttribute("role", "status");
  group.className = styles.reward;
  group.style.left = Math.max(90, Math.min(innerWidth - 90, box.left + box.width / 2)) + "px";
  group.style.top = Math.max(128, Math.min(innerHeight - 100, box.top > 172 ? box.top - 48 : box.bottom + 100)) + "px";
  const coin = new Image(28, 28);
  coin.alt = "";
  coin.src = REWARD_ICON_SRC.point;
  group.append(coin, "+" + points + " M");
  document.body.append(group);
  try {
    if (reduced) {
      await new Promise(resolve => setTimeout(resolve, 190));
      return;
    }
    const THREE = await import("three");
    await coin.decode();
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    const texture = new THREE.Texture(coin);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
    try {
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setSize(180, 100);
      renderer.domElement.className = styles.scene;
      renderer.domElement.setAttribute("aria-hidden", "true");
      group.append(renderer.domElement);
      const camera = new THREE.OrthographicCamera(-90, 90, 100, 0, 0.1, 10);
      camera.position.z = 2;
      const scene = new THREE.Scene();
      const coins = [-1, 0, 1].map(() => {
        const sprite = new THREE.Sprite(material);
        scene.add(sprite);
        return sprite;
      });
      const start = performance.now();
      await new Promise<void>(resolve => {
        function frame(now: number) {
          const t = Math.min(1, (now - start) / 620);
          coins.forEach((sprite, index) => {
            const arc = Math.sin(Math.PI * t);
            sprite.position.set((index - 1) * 64 * arc - 18 * t, 8 + arc * (index === 1 ? 76 : 52), 0);
            sprite.scale.setScalar(26 - 8 * t);
          });
          renderer.render(scene, camera);
          if (t < 1) requestAnimationFrame(frame);
          else resolve();
        }
        frame(start);
      });
    } finally {
      material.dispose();
      texture.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  } finally {
    group.remove();
  }
}
