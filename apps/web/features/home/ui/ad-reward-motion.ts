import { REWARD_ICON_SRC } from "@/components/fan-ui/reward-icon";

export async function showReward(points: number, reduced: boolean, anchor: HTMLAnchorElement) {
  const box = anchor.getBoundingClientRect();
  const group = document.createElement("div");
  group.setAttribute("role", "status");
  group.style.cssText = "position:fixed;z-index:9999;pointer-events:none;display:flex;align-items:center;gap:4px;font-weight:700;background:var(--color-coin);color:var(--color-coin-ink);border-radius:24px;padding:6px 12px;transform:translate(-50%,-50%)";
  group.style.left = Math.max(60, Math.min(innerWidth - 60, box.left + box.width / 2)) + "px";
  group.style.top = Math.max(68, Math.min(innerHeight - 32, box.top + box.height / 2)) + "px";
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
    const { QuadraticBezierCurve, Vector2 } = await import("three");
    const animations = [-1, 0, 1].map(direction => {
      const sprite = coin.cloneNode() as HTMLImageElement;
      sprite.style.cssText = "position:absolute;left:12px;width:18px;height:18px";
      group.append(sprite);
      const curve = new QuadraticBezierCurve(new Vector2(direction * 32, 12), new Vector2(direction * 48, -76), new Vector2(0, 0));
      return sprite.animate(curve.getPoints(24).map(({ x, y }, i) => ({
        transform: `translate(${x}px,${y}px) scale(${1 - i / 40})`, opacity: Math.min(1, (24 - i) / 4)
      })), { duration: 640, fill: "both" }).finished;
    });
    await Promise.all(animations);
  } finally {
    group.remove();
  }
}
