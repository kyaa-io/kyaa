"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanListRow } from "@/components/fan-ui/fan-item-row";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import { FanText } from "@/components/fan-ui/fan-text";
import type { FanDialogPrimary } from "@/components/fan-ui/fan-dialog";
import { GroupRequestError } from "@/features/groups/ui/use-group-resource";
import { creatorFieldErrors, dailyCategoryOrder, type CreatorField, type ItemCategory } from "@/features/post-items/domain/post-items";
import { kindName } from "@/features/post-items/ui/post-items";
import { dailyCopy } from "@/i18n/catalogs/features__daily";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import type { AppLocale } from "@/i18n/locales";
import { mergeLatest, myItemResultSchema, suggestionsSchema, valuesOf, type MyItem, type MyItemValues as Values, type Suggestion } from "../domain/my-posts";
import type { MyPostsState } from "./use-my-posts";
import styles from "./my-posts.module.css";

const blank: Values = { category: "place", brand: "", name: "", linkUrl: "", comment: "", region: "", address: "", hours: "", isAd: false };
const limits: Record<CreatorField, number> = { name: 120, brand: 80, linkUrl: 500, comment: 300, region: 40, address: 160, hours: 120 };
const labels = { name: "fieldName", brand: "fieldBrand", linkUrl: "fieldLink", comment: "fieldNote", region: "fieldRegion", address: "fieldAddress", hours: "fieldHours" } as const;
const productFields = ["brand", "name", "linkUrl"] as const, placeFields = ["name", "region", "address", "hours"] as const;
const fieldsOf = (category: ItemCategory): readonly CreatorField[] => [...category === "place" ? placeFields : productFields, "comment"];
const isPlace = (category: ItemCategory) => category === "place";
/** The design's field frames (390 · 1440), for the design comparison. */
const fieldNodes: Partial<Record<CreatorField, string>> = { brand: "141:5209 141:5659", name: "141:5213 141:5663", linkUrl: "141:5217 141:5667", comment: "141:5221 141:5671" };
const categoryNodes: Record<ItemCategory, string> = { place: "141:5201 141:5651", fashion: "141:5203 141:5653", beauty: "141:5205 141:5655", food: "141:5207 141:5657" };
const keys = Object.keys(blank) as (keyof Values)[];
/** Whether the stored row holds what one save sent (the server trims the text). */
const wrote = (row: Values, sent: Values) => keys.every(key => row[key] === (typeof sent[key] === "string" ? sent[key].trim() : sent[key]));

export type ItemFormTarget = { noticeId: string; item: MyItem | null };
type Status = "idle" | "saving" | "failed" | "full" | "stale" | "fetching" | "latestFailed";

/** The chips of the form: one choice of a few, drawn with the shared chip tabs. */
export function ChoiceChips<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { key: T; label: string; figmaNode?: string }[]; onChange: (key: T) => void }) {
  return <FanTabs variant="chip" className={styles.chips} label={label} current={value} items={options.map(option => ({ key: option.key, label: option.label, figmaNode: option.figmaNode, immediate: true, onSelect: () => onChange(option.key) }))} />;
}

/** Add or correct one item inside the sheet: the fields for the body, and what the sheet's bottom button does now.
 * Adding starts with a name search; "save" is there only once the fields are on screen. */
export function useItemForm({ target, mine, locale, onSaved }: { target: ItemFormTarget; mine: MyPostsState; locale: AppLocale; onSaved: () => void }): { body: ReactNode; primary: FanDialogPrimary; error: string | null; back: (() => boolean); adding: boolean } {
  const t = dailyCopy(locale), items = postItemCopy(locale);
  const first = target.item ? valuesOf(target.item) : blank;
  const [values, setValues] = useState<Values>(first);
  /** The stored values as last read (none for a new item), and the fields a conflict already found to be the creator's own edits. */
  const read = useRef<Values | null>(target.item ? first : null);
  const own = useRef<ReadonlySet<keyof Values>>(new Set());
  const [current, setCurrent] = useState(target.item);
  /** The id of the item being added. */
  const addId = useRef("");
  /** What each save since that read sent: one of them may have been written without an answer. */
  const sent = useRef<Values[]>([]);
  const [detail, setDetail] = useState(Boolean(target.item));
  const [image, setImage] = useState<string | null>(null);
  const [errors, setErrors] = useState<CreatorField[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [latest, setLatest] = useState<Values | null>(null);
  const [found, setFound] = useState<{ key: string; items: Suggestion[] | "failed" } | null>(null);
  const inputs = useRef<Partial<Record<CreatorField, HTMLInputElement | HTMLTextAreaElement | null>>>({});
  const query = values.name.trim(), searching = !detail && query.length >= 2, searchKey = `${values.category}:${query}`;
  const { request, reload } = mine;

  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void request(`/api/daily/mine/suggest?${new URLSearchParams({ category: values.category, q: query })}`, { signal: controller.signal })
        .then(value => { if (!controller.signal.aborted) setFound({ key: searchKey, items: suggestionsSchema.parse(value).items }); })
        .catch(() => { if (!controller.signal.aborted) setFound({ key: searchKey, items: "failed" }); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [searching, searchKey, query, values.category, request]);

  // What is typed while a save or a re-read is on its way would be lost when it lands.
  const busy = status === "saving" || status === "fetching";
  const change = (key: keyof Values, value: string | boolean) => {
    if (busy) return;
    setValues(list => ({ ...list, [key]: value }));
    setErrors(list => list.filter(field => field !== key));
    if (status === "failed" || status === "full") setStatus("idle");
  };
  const changeCategory = (category: ItemCategory) => {
    if (busy) return;
    // Between a place and a product only the name, the note and the ad mark carry over.
    if (isPlace(category) !== isPlace(values.category)) { setValues(list => ({ ...blank, category, name: list.name, comment: list.comment, isAd: list.isAd })); setImage(null); setErrors([]); }
    else change("category", category);
  };
  const payload = () => ({
    category: values.category, name: values.name, comment: values.comment, isAd: values.isAd,
    ...(isPlace(values.category)
      ? { region: values.region, address: values.address, hours: values.hours }
      : { brand: values.brand, linkUrl: values.linkUrl }),
    ...(image ? { imageUrl: image } : {}),
  });
  const save = async () => {
    const item = payload(), wrong = creatorFieldErrors(item);
    setErrors(wrong);
    if (wrong.length > 0) { inputs.current[fieldsOf(values.category).find(field => wrong.includes(field))!]?.focus(); return; }
    setStatus("saving");
    // A product turned into a place loses its brand and shop address, which the place form has no field for.
    const patch = (row: MyItem) => request(`/api/daily/mine/items/${row.id}`, { method: "PATCH", body: JSON.stringify({ action: "edit", updatedAt: row.updatedAt,
      item: isPlace(values.category) && !isPlace(row.category) ? { ...item, brand: "", linkUrl: "" } : item }) });
    const add = () => {
      addId.current ||= crypto.randomUUID();
      return request("/api/daily/mine/items", { method: "POST", body: JSON.stringify({ noticeId: target.noticeId, itemId: addId.current, item }) });
    };
    const before = [...sent.current];
    sent.current.push(values);
    const send = async () => {
      try {
        return await (current ? patch(current) : add());
      } catch (error) {
        if (!(error instanceof GroupRequestError && error.status === 409) || before.length === 0) throw error;
        // An earlier save of this form may have been written without an answer: correct that row, unless someone else has changed it.
        const { item: row } = myItemResultSchema.parse(await request(`/api/daily/mine/items/${current?.id ?? addId.current}`));
        if (!before.some(values => wrote(valuesOf(row), values))) throw error;
        return patch(row);
      }
    };
    try {
      myItemResultSchema.parse(await send());
      await reload();
      onSaved();
    } catch (error) {
      setStatus(error instanceof GroupRequestError && (error.status === 409 || error.status === 404) ? "stale" : error instanceof GroupRequestError && error.code === "DAILY_MINE_FULL" ? "full" : "failed");
    }
  };
  const loadLatest = async () => {
    const id = current?.id ?? addId.current;
    if (!id) return;
    setStatus("fetching");
    try {
      const { item } = myItemResultSchema.parse(await request(`/api/daily/mine/items/${id}`));
      const stored = valuesOf(item), merged = mergeLatest([...(read.current ? [read.current] : []), ...sent.current], own.current, values, stored);
      read.current = stored; own.current = merged.own; sent.current = [];
      setValues(merged.values); setLatest(stored); setCurrent(item); setStatus("idle");
    } catch (error) {
      // The item is gone: the typed values move into a new one.
      if (error instanceof GroupRequestError && error.status === 404) { addId.current = ""; read.current = null; own.current = new Set(); sent.current = []; setCurrent(null); setLatest(null); setStatus("idle"); }
      else setStatus("latestFailed");
    }
  };
  const pick = (suggestion: Suggestion) => {
    setValues(list => ({ ...list, name: suggestion.name, ...(isPlace(list.category)
      ? { region: suggestion.region ?? "", address: suggestion.address ?? "", hours: suggestion.hours ?? "" }
      : { brand: suggestion.brand ?? "", linkUrl: suggestion.linkUrl ?? "" }) }));
    setImage(suggestion.imageUrl); setDetail(true);
  };
  const manual = () => { setValues(list => ({ ...blank, category: list.category, name: list.name.trim(), comment: list.comment, isAd: list.isAd })); setImage(null); setDetail(true); };

  /** "Latest value …  Use this" under a field the creator edited that someone else also changed. */
  const newer = (key: keyof Values, shown: (value: Values) => string) => latest && latest[key] !== values[key] && <div className={styles.latest}>
    <FanText role="meta">{t("latestValue")}</FanText>
    <FanText role="meta" className={styles.latestValue}>{shown(latest) || t("emptyValue")}</FanText>
    <FanAction variant="neutral" size="sm" onClick={() => change(key, latest[key])}>{t("useLatest")}</FanAction>
  </div>;
  const field = (name: CreatorField) => {
    const id = `my-item-${name}`, wrong = errors.includes(name), tooLong = values[name].trim().length > limits[name];
    const message = wrong && (name === "name" && !values.name.trim() ? t("nameRequired") : name === "linkUrl" && !tooLong ? t("linkHttps") : t("tooLong", limits[name]));
    const shared = { id, value: values[name], readOnly: busy, "aria-invalid": wrong || undefined, "aria-describedby": wrong ? `${id}-error` : undefined };
    return <div key={name} className={styles.field} data-figma-node={fieldNodes[name]}>
      <label htmlFor={id}><FanText role="label">{t(labels[name])}</FanText></label>
      {name === "comment"
        ? <textarea {...shared} rows={2} className={styles.textarea} ref={node => { inputs.current[name] = node; }} onChange={event => change(name, event.target.value)} />
        : <input {...shared} type={name === "linkUrl" ? "url" : "text"} inputMode={name === "linkUrl" ? "url" : undefined} autoComplete="off" className={styles.input} ref={node => { inputs.current[name] = node; }} onChange={event => change(name, event.target.value)} />}
      {message && <FanText role="meta" as="p" id={`${id}-error`} className={styles.error}>{message}</FanText>}
      {newer(name, value => value[name])}
    </div>;
  };
  const categories = <div className={styles.field} data-figma-node="141:5198 141:5648">
    <FanText role="label">{t("fieldCategory")}</FanText>
    <ChoiceChips label={t("fieldCategory")} value={values.category} options={dailyCategoryOrder.map(key => ({ key, label: kindName(key, locale), figmaNode: categoryNodes[key] }))} onChange={changeCategory} />
    {newer("category", value => kindName(value.category, locale))}
  </div>;

  const results = searching && (found?.key !== searchKey
    ? <FanSkeleton shape="block" height={64} />
    : found.items === "failed" ? null
      : found.items.length === 0 ? <FanState kind="empty" className={styles.centered} title={t(isPlace(values.category) ? "noPlace" : "noProduct")} />
        : <ul className={styles.rows}>{found.items.map(suggestion => <li key={`${suggestion.brand}:${suggestion.name}`} data-row="">
          <FanListRow onClick={() => pick(suggestion)}>
            <span className={styles.lines}>
              <FanText role="item">{suggestion.name}</FanText>
              {(isPlace(values.category) ? suggestion.region : suggestion.brand) && <FanText role="meta">{isPlace(values.category) ? suggestion.region : suggestion.brand}</FanText>}
            </span>
          </FanListRow></li>)}</ul>);

  // Only the button in the sheet's footer saves: Enter in the name search sends nothing.
  const submit = (event: FormEvent) => event.preventDefault();
  const body = <form className={styles.form} noValidate onSubmit={submit} data-my-item-form={detail ? "detail" : "search"}>
    {categories}
    {detail ? fieldsOf(values.category).map(field) : field("name")}
    {detail && <div className={styles.field} data-figma-node="141:5225 141:5675">
      <FanText role="label">{t("fieldAd")}</FanText>
      <ChoiceChips label={t("fieldAd")} value={values.isAd ? "yes" : "no"} options={[{ key: "no", label: t("adNo"), figmaNode: "141:5228 141:5678" }, { key: "yes", label: items("ad"), figmaNode: "141:5230 141:5680" }]} onChange={key => change("isAd", key === "yes")} />
      {newer("isAd", value => value.isAd ? items("ad") : t("adNo"))}
    </div>}
    {results}
    {!detail && query && <FanAction variant="neutral" fullWidth onClick={manual}>{t("manual")}</FanAction>}
  </form>;

  const conflict = status === "stale" || status === "fetching" || status === "latestFailed";
  return {
    adding: !current,
    body,
    primary: conflict
      ? { label: t("loadLatest"), onClick: () => void loadLatest(), loading: status === "fetching" }
      : { label: t("save"), onClick: () => void save(), loading: status === "saving", disabled: !detail, figmaNode: "141:5233 141:5683" },
    error: status === "failed" ? t("saveFailed") : status === "full" ? t("full") : status === "stale" || status === "fetching" ? t("changedElsewhere") : status === "latestFailed" ? t("latestFailed") : null,
    /** Back inside the form: from the fields of a new item to the search, keeping the name. */
    back: () => {
      if (target.item || !detail) return false;
      setDetail(false); setStatus("idle"); setErrors([]);
      return true;
    },
  };
}
