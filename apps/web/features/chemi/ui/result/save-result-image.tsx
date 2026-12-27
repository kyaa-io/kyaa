"use client";

import { useEffect, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { showFanToast } from "@/components/fan-ui/fan-toast";
import { useReadingCopy } from "@/features/chemi/i18n/reading-ui";

/** frame 카드 그림의 빈 칸에 적는 글: 본문 아래 이름표 한 줄, 작은 칸 둘(날짜), 아래 큰 칸 한 줄. */
export type CardExtras = { label?: string; boxes?: readonly string[]; footer?: string };

/** 하단 잉크색 그라데이션(K-09864c): 카드 높이 60% 에서 투명하게 시작해 70% 부터 잉크색으로 찬다. 글자는 그 위에 흰색으로 얹는다. */
const INK = "28 28 28";
const INK_FADE_START = 0.6;
const INK_FADE_END = 0.7;
/** 날짜 줄은 왼쪽 여백 90px 에서 시작해 로고(오른쪽 860px~) 앞 40px 까지만 쓴다. */
export const DATE_LEFT = 90;
export const DATE_MAX_WIDTH = 730;
export const DATE_FONT_MAX = 36;
export const DATE_FONT_MIN = 24;

/** 날짜 줄 글자 크기: 36px 에서 시작해 폭이 DATE_MAX_WIDTH 안에 들어올 때까지 2px 씩 줄이고, 24px 아래로는 내려가지 않는다. widthAt 은 그 크기로 쓴 글의 폭(px). */
export function fitDateLineSize(widthAt: (size: number) => number) {
  let size = DATE_FONT_MAX;
  while (size > DATE_FONT_MIN && widthAt(size) > DATE_MAX_WIDTH) size -= 2;
  return size;
}
/** 공유 카드 사진을 원본보다 키우는 최대 배율. */
const MAX_ART_ENLARGE = 1.25;

export async function renderResultImage(title: string, detail: string, art?: string, reversed = false, frame: boolean | "poster" = false, extras?: CardExtras, ink = false, dateLine?: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  ctx.fillStyle = "#fff5f8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let top = 560;
  if (art) {
    const image = new Image();
    image.src = art;
    await image.decode();
    if (frame) {
      ctx.drawImage(image, 0, 0, 1080, 1920);
      top = 780;
      if (frame === "poster") {
        // Print in the top label and a solid footer, keeping the portrait clear.
        top = 124;
        ctx.fillStyle = "#fff5e8";
        ctx.fillRect(0, 1140, canvas.width, canvas.height - 1140);
      }
    } else {
    // 원본의 1.25배보다 크게 늘리지 않는다(작은 그림이 뿌예지지 않게). 720px 정사각 원본은 900 칸을 채우고, 176px 아바타는 220px 로 그린다.
    const scale = Math.min(MAX_ART_ENLARGE, 900 / image.naturalWidth, 940 / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    ctx.save();
    ctx.translate(540, ink ? 640 : 580);
    if (reversed) ctx.rotate(Math.PI);
    ctx.drawImage(image, -width / 2, -height / 2, width, height);
    ctx.restore();
    top = 620 + height / 2;
    }
  }

  if (ink && !frame) {
    const fade = ctx.createLinearGradient(0, canvas.height * INK_FADE_START, 0, canvas.height * INK_FADE_END);
    fade.addColorStop(0, `rgb(${INK} / 0)`);
    fade.addColorStop(1, `rgb(${INK})`);
    ctx.fillStyle = fade;
    ctx.fillRect(0, canvas.height * INK_FADE_START, canvas.width, canvas.height * (1 - INK_FADE_START));
  }
  ctx.fillStyle = ink && !frame ? "#fff" : "#1c1c1c";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  function wrap(value: string, font: string) {
    if (!ctx) return [];
    ctx.font = font;
    const lines: string[] = [];
    for (const paragraph of value.split("\n")) {
      let line = "";
      for (const word of paragraph.match(/\S+\s*|\s+/gu) ?? []) {
        if (line && ctx.measureText(line + word.trimEnd()).width > (frame ? 610 : 872)) {
          lines.push(line.trim());
          line = "";
        }
        for (const char of word) {
          if (line && ctx.measureText(line + char).width > (frame ? 610 : 872)) {
            lines.push(line.trim());
            line = "";
          }
          line += char;
        }
      }
      lines.push(line.trim());
    }
    return lines;
  }
  function write(value: string, font: string, lineHeight: number, maxLines: number) {
    if (!ctx) return;
    const lines = wrap(value, font);
    lines.slice(0, maxLines).forEach((line, index) => {
      ctx.fillText(index === maxLines - 1 && lines.length > maxLines ? line.trimEnd() + "…" : line, 540, top, frame ? 610 : 900);
      top += lineHeight;
    });
  }

  // 잉크색이 다 찬 자리부터 글을 쓴다.
  if (ink && !frame) top = canvas.height * INK_FADE_END;
  write(title, "bold 70px system-ui", 92, 2);
  if (frame === "poster") top = 1300;
  else if (frame) top = 945;
  else top += 24;
  if (frame) {
    const paragraphs = detail.split("\n");
    const dates = frame === true && paragraphs.length > 1 && paragraphs.at(-1)?.includes(" · ") ? paragraphs.pop() : undefined;
    write(paragraphs.join("\n"), "38px system-ui", 48, 3);
    if (dates) {
      top = 1249;
      write(dates, "36px system-ui", 46, 3);
    }
    if (frame === true && extras) {
      // 본문이 두 줄 안이면 이름표를 한 줄 더 놓는다(세 줄이면 본문 칸이 가득 차 이름표는 뺀다).
      if (extras.label && top <= 945 + 2 * 48) write(extras.label, "34px system-ui", 44, 1);
      extras.boxes?.slice(0, 2).forEach((text, index) => {
        ctx.font = "bold 40px system-ui";
        ctx.fillText(text, [367, 712][index]!, 1139, 290);
      });
      if (extras.footer) {
        const lines = wrap(extras.footer, "36px system-ui").slice(0, 3);
        top = 1302 - lines.length * 23;
        write(extras.footer, "36px system-ui", 46, 3);
      }
    }
  } else write(detail, "44px system-ui", 60, Math.min(art ? 7 : Infinity, Math.floor((1710 - top) / 60)));
  const logo = new Image();
  logo.src = "/images/guest-home/kyaa-wordmark.svg";
  await logo.decode();
  const logoWidth = 130;
  const logoHeight = logoWidth * logo.naturalHeight / logo.naturalWidth;
  ctx.drawImage(logo, frame ? 475 : 990 - logoWidth, frame === true ? 1470 : 1740, logoWidth, logoHeight);
  // 날짜 줄(K-09864c): 잉크색 위 맨 아래, 로고와 같은 줄 왼쪽에 흰 글자로 쓴다. 길면 글자를 줄여 로고에 닿지 않게 한다.
  if (dateLine && !frame) {
    const size = fitDateLineSize((candidate) => {
      ctx.font = `${candidate}px system-ui`;
      return ctx.measureText(dateLine).width;
    });
    ctx.font = `${size}px system-ui`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(dateLine, DATE_LEFT, 1740 + logoHeight / 2, DATE_MAX_WIDTH);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => value ? resolve(value) : reject(new Error("PNG unavailable")), "image/png");
  });
  return new File([blob], "kyaa-chemi.png", { type: "image/png" });
}

export function SaveResultImage({ title = "", detail = "", extras, art, reversed, frame = false, ink = false, dateLine, primary = false, prepared: given }: {
  title?: string;
  /** 화면에 이미 그린 카드를 그대로 저장한다(몰아보기). file 이 undefined 면 그리는 중, null 이면 그리기 실패. */
  prepared?: { file: File | null | undefined; retry: () => void };
  detail?: string;
  /** frame 카드 그림의 작은 칸·아래 칸에 적는 글(크리스마스 날짜·가까운 달). */
  extras?: CardExtras;
  art?: string;
  reversed?: boolean;
  primary?: boolean;
  frame?: boolean | "poster";
  /** 하단 잉크색 그라데이션 위에 흰 글자로 그린다(운세 자랑하기 카드). 틀(frame) 카드에는 쓰지 않는다. */
  ink?: boolean;
  /** 잉크색 카드 맨 아래 왼쪽에 쓰는 날짜 한 줄(선택 언어 형식). */
  dateLine?: string;
}) {
  const text = useReadingCopy();
  const [prepared, setPrepared] = useState<{ key: string; file: File | null }>();
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const extrasKey = JSON.stringify(extras ?? null);
  const key = JSON.stringify([title, detail, extrasKey, art, reversed, frame, ink, dateLine, retry]);
  const external = Boolean(given);
  const ready = given ? given.file : prepared?.key === key ? prepared.file : undefined;
  useEffect(() => {
    if (external) return;
    let current = true;
    renderResultImage(title, detail, art, reversed, frame, (JSON.parse(extrasKey) as CardExtras | null) ?? undefined, ink, dateLine)
      .then((file) => { if (current) setPrepared({ key, file }); })
      .catch(() => { if (current) setPrepared({ key, file: null }); });
    return () => { current = false; };
  }, [external, key, title, detail, extrasKey, art, reversed, frame, ink, dateLine]);

  async function save() {
    const file = ready;
    if (file === undefined) return;
    if (!file) {
      showFanToast({ title: text("cardSaveFailed"), tone: "error" });
      if (given) given.retry();
      else setRetry(retry + 1);
      return;
    }
    setSaving(true);
    try {
      const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      if (appleMobile && navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        showFanToast({ title: text("cardSaveFailed"), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <FanAction variant={primary ? "primary" : "secondary"} fullWidth={primary}
      loading={saving || ready === undefined} onClick={() => void save()}>
      {text("saveResultImage")}
    </FanAction>
  );
}
