"use client";
import { useEffect, useRef } from "react";
import * as THREE from "three";

const DURATION = 1300;

function faceTexture(label: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#d11b62";
  context.fillRect(0, 0, 256, 256);
  context.strokeStyle = "#ffffff";
  context.lineWidth = 10;
  context.beginPath(); context.arc(128, 128, 104, 0, Math.PI * 2); context.stroke();
  context.fillStyle = "#ffffff";
  context.textAlign = "center"; context.textBaseline = "middle";
  context.font = "800 64px 'Pretendard Variable', sans-serif";
  // The cylinder cap maps the canvas a quarter turn off the camera's view; turn the word back.
  context.translate(128, 128);
  context.rotate(-Math.PI / 2);
  context.fillText(label.slice(0, 6), 0, 4, 196);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** One stamp drop: the brand's stamp falls, presses down, and a ring spreads. three.js lives only in this chunk. */
export default function StampBurstCanvas({ label, onDone }: { label: string; onDone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, failIfMajorPerformanceCaveat: true }); }
    catch { done.current(); return; }
    const size = canvas.clientWidth;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(size, size, false);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
    camera.position.set(0, 4.2, 5.4); camera.lookAt(0, 0, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const light = new THREE.DirectionalLight(0xffffff, 2.2); light.position.set(2, 6, 4); scene.add(light);
    const texture = faceTexture(label);
    const side = new THREE.MeshStandardMaterial({ color: 0xad1457, metalness: 0.3, roughness: 0.4 });
    const face = new THREE.MeshStandardMaterial({ map: texture, metalness: 0.1, roughness: 0.5 });
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.22, 64), [side, face, face]);
    scene.add(coin);
    const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xd11b62, transparent: true, opacity: 0, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1.08, 64), ringMaterial);
    ring.rotation.x = -Math.PI / 2; ring.position.y = -0.12; scene.add(ring);
    const start = performance.now();
    let frame = 0, slow = 0, last = start;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION);
      if (now - last > 1000 / 24) slow += 1;
      last = now;
      const fall = Math.min(1, t / 0.4);
      const eased = 1 - Math.pow(1 - fall, 3);
      coin.position.y = 3 * (1 - eased);
      coin.rotation.y = (1 - eased) * Math.PI * 3;
      const press = t > 0.4 && t < 0.55 ? Math.sin(((t - 0.4) / 0.15) * Math.PI) : 0;
      coin.scale.set(1 + press * 0.12, 1 - press * 0.35, 1 + press * 0.12);
      const spread = t > 0.42 ? (t - 0.42) / 0.58 : 0;
      ring.scale.setScalar(1 + spread * 1.6);
      ringMaterial.opacity = spread > 0 ? 0.7 * (1 - spread) : 0;
      renderer.render(scene, camera);
      if (t < 1 && slow < 6) frame = requestAnimationFrame(tick); else done.current();
    };
    frame = requestAnimationFrame(tick);
    const lost = (event: Event) => { event.preventDefault(); cancelAnimationFrame(frame); done.current(); };
    canvas.addEventListener("webglcontextlost", lost);
    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener("webglcontextlost", lost);
      texture.dispose(); side.dispose(); face.dispose(); ringMaterial.dispose();
      coin.geometry.dispose(); ring.geometry.dispose(); renderer.dispose();
    };
  }, [label]);
  return <canvas ref={canvasRef} aria-hidden="true" />;
}
