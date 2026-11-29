"use client";
import { Save } from "lucide-react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { useState } from "react";
import { hasHangul } from "@/i18n/hangul";
import { APP_LOCALE_NATIVE_NAMES } from "@/i18n/locales";
import { DISPLAY_NAME_LOCALES, type DisplayNameLocale } from "@/features/fanpage/domain/creator-names";
import type { AdminLocale } from "./operations-shell";
import styles from "./admin.module.css";

export type AdminDisplayNames = { celebrityId: string; names: Partial<Record<DisplayNameLocale, string>> };

/** The creator's name in the 11 languages that have no Korean/English row of their own. A blank language shows the English name; Korean letters are refused. It saves on its own, like the follower counts. */
export function CreatorDisplayNamesEditor({ celebrityId, names, englishName, locale, canEdit, unavailable = false, save }: {
  celebrityId: string; names: Partial<Record<DisplayNameLocale, string>>; englishName: string; locale: AdminLocale; canEdit: boolean; unavailable?: boolean;
  save: (celebrityId: string, names: Partial<Record<DisplayNameLocale, string>>) => Promise<Partial<Record<DisplayNameLocale, string>>>;
}) {
  const ko = locale === "ko";
  const [saved, setSaved] = useState(names);
  const [values, setValues] = useState<Record<DisplayNameLocale, string>>(() => Object.fromEntries(DISPLAY_NAME_LOCALES.map((code) => [code, names[code] ?? ""])) as Record<DisplayNameLocale, string>);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const changed = DISPLAY_NAME_LOCALES.filter((code) => values[code].trim() !== (saved[code] ?? ""));
  const invalid = DISPLAY_NAME_LOCALES.filter((code) => hasHangul(values[code]) || values[code].trim().length > 120);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!changed.length || invalid.length) return;
    setState("saving");
    try {
      setSaved(await save(celebrityId, Object.fromEntries(changed.map((code) => [code, values[code].trim()]))));
      setState("saved");
    } catch { setState("error"); }
  }
  return (
    <form className={styles.cmsForm} onSubmit={submit} aria-label={ko ? "언어별 이름" : "Names by language"}>
      <fieldset disabled={!canEdit || unavailable || state === "saving"}>
        <legend>{ko ? "언어별 이름" : "Names by language"}</legend>
        {unavailable && <p role="alert" className={styles.cmsMessage}>{ko ? "불러오지 못했습니다." : "Could not load the names."}</p>}
        {!unavailable && DISPLAY_NAME_LOCALES.map((code) => (
          <label key={code}>
            <span>{APP_LOCALE_NATIVE_NAMES[code]}</span>
            <input
              autoComplete="off" lang={code} value={values[code]} placeholder={englishName} aria-invalid={invalid.includes(code) || undefined}
              onChange={(event) => { setValues((current) => ({ ...current, [code]: event.target.value })); setState("idle"); }}
            />
          </label>
        ))}
        {!unavailable && invalid.length > 0 && <p role="alert" className={styles.cmsMessage}>{ko ? "한글은 넣을 수 없습니다. 그 언어의 표기나 영문 이름을 적어 주세요." : "Korean letters are not allowed. Enter the name in that language or the English name."}</p>}
      </fieldset>
      {state === "saved" && <p role="status" className={styles.cmsMessage}>{ko ? "언어별 이름을 저장했습니다." : "Names saved."}</p>}
      {state === "error" && <p role="alert" className={styles.cmsMessage}>{ko ? "저장하지 못했습니다." : "Could not save."}</p>}
      {canEdit && !unavailable && (
        <div className={styles.formActions}>
          <FanAction type="submit" variant="secondary" leadingIcon={<Save aria-hidden="true" />} disabled={state === "saving" || !changed.length || invalid.length > 0}>
            {ko ? "이름 저장" : "Save names"}
          </FanAction>
        </div>
      )}
    </form>
  );
}
