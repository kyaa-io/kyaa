"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { personalityCreators } from "@/features/chemi/domain/personality-match";
import { parsePersonalityType, type QuizStrength } from "@/features/chemi/domain/personality-quiz";
import type { PersonalityCopy } from "@/features/chemi/personality/copy";
import type { AppLocale } from "@/i18n/locales";
import scene from "../fortune/scene.module.css";
import { TypeBonus } from "./type-bonus";
import { TypeEntry } from "./type-entry";
import { TypeInput } from "./type-input";
import { TypeMatch, TypePick } from "./type-match";
import { typeArt } from "./type-art";
import { TypeQuiz } from "./type-quiz";
import { TypeResult } from "./type-result";
import styles from "./type-screen.module.css";

type Step = "entry" | "input" | "quiz" | "result" | "pick" | "match" | "bonus";
const steps: readonly Step[] = ["entry", "input", "quiz", "result", "pick", "match", "bonus"];

/** 단계는 주소(?step=)에 있어서 새로 고침해도 같은 자리이고, 뒤로 가기는 한 단계씩이다. */
export function TypeScreen({ locale, copy }: Readonly<{ locale: AppLocale; copy: PersonalityCopy }>) {
  const params = useSearchParams();
  const type = parsePersonalityType(params.get("type") ?? "");
  const creator = personalityCreators.find((value) => value === params.get("c")) ?? null;
  const asked = steps.find((value) => value === params.get("step")) ?? "entry";
  // 4글자 없이는 입구·직접 입력·테스트만 열린다.
  const step: Step = !type && !["entry", "input", "quiz"].includes(asked) ? "entry" : asked === "match" && !creator ? "pick" : asked;
  const [strengths, setStrengths] = useState<QuizStrength[] | null>(null);

  const link = (next: Record<string, string | null>) => {
    const query = new URLSearchParams({ locale });
    for (const [key, value] of Object.entries(next)) if (value) query.set(key, value);
    return `/chemi/type?${query}`;
  };
  // 서버를 다시 부르지 않고 주소만 바꾼다. 뒤로 가기는 한 단계씩이다(Next 가 pushState 를 useSearchParams 에 이어 준다).
  const go = (next: Record<string, string | null>) => window.history.pushState(null, "", link(next));

  return (
    <div className={`${scene.page} ${styles.frame}`} data-type-frame="" data-type-step={step}>
      <div className={`${scene.stage} ${styles.stage}`}>
        <picture className={`${scene.art} ${styles.art}`}>
          <source media="(min-width: 1024px)" srcSet={typeArt.pc} />
          <img src={typeArt.mobile} alt="" />
        </picture>
        <div className={`${scene.controls} ${styles.panel}`}>
          <FanHeading as="h1">{copy.ui.title}</FanHeading>
          {step === "entry" && <TypeEntry copy={copy} locale={locale} onKnow={() => go({ step: "input" })} onQuiz={() => go({ step: "quiz" })} />}
          {step === "input" && <TypeInput copy={copy} initial={type} onDone={(value) => go({ step: "pick", type: value })} />}
          {step === "quiz" && <TypeQuiz copy={copy} onDone={(value, strong) => { setStrengths(strong); go({ step: "result", type: value }); }} />}
          {step === "result" && type && (
            <TypeResult copy={copy} type={type} strengths={strengths} onChange={(value) => window.history.replaceState(null, "", link({ step: "result", type: value }))}
              onMatch={() => go({ step: "pick", type })} onRetake={() => go({ step: "quiz" })} />
          )}
          {step === "pick" && type && (
            <TypePick copy={copy} locale={locale} type={type} onChoose={(value) => go({ step: "match", type, c: value })} onChange={() => go({ step: "input", type })} />
          )}
          {step === "match" && type && creator && (
            <TypeMatch copy={copy} locale={locale} type={type} creator={creator}
              onBonus={() => go({ step: "bonus", type, c: creator })} onOther={() => go({ step: "pick", type })} onChange={() => go({ step: "input", type })} />
          )}
          {step === "bonus" && type && <TypeBonus copy={copy} locale={locale} type={type} back={link({ step: "match", type, c: creator })} />}
        </div>
      </div>
    </div>
  );
}
