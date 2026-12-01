import Link from "./fan-ui/hover-prefetch-link";
import { FanText } from "./fan-ui/fan-text";
import { ArrowLeft } from "lucide-react";

import { FocusFlowFrame } from "./fan-shell/focus-flow-frame";
import { FanLanguageSwitch } from "./fan-shell/fan-language-switch";
import type { FanLocale } from "./fan-shell/fan-app-shell";
import type { LegalDocumentContent, LegalDocumentId } from "./legal-content";
import type { CommerceDocumentId } from "./legal-commerce-content";
import type { AboutDocumentId } from "./about-content";
import { legalLabels } from "./legal-content";
import styles from "./legal-page.module.css";

export function LegalPage({
  document,
  documentId,
  locale,
  pathname = `/${documentId}`,
}: {
  document: LegalDocumentContent;
  documentId: LegalDocumentId | CommerceDocumentId | AboutDocumentId;
  locale: FanLocale;
  /** 언어를 바꿔도 머무를 주소. 문서 이름과 주소가 다른 화면(이전 약관)만 넘긴다. */
  pathname?: string;
}) {
  const labels = legalLabels[locale];
  const nextLocale = locale === "ko" ? "en" : "ko";
  const effectiveDate = document.effectiveDate ?? labels.effectiveDate[documentId as LegalDocumentId];

  return (
    <FocusFlowFrame
      locale={locale}
      mainId="legal-document-main"
      showFooter
      headerActions={
        <div className={styles.headerActions}>
          <Link className={styles.homeLink} href={`/?locale=${locale}`} aria-label={labels.homeAriaLabel}>
            <ArrowLeft aria-hidden="true" />
            {labels.home}
          </Link>
          <FanLanguageSwitch
            locale={locale}
            href={`${pathname}?locale=${nextLocale}`}
            ariaLabel={labels.languageAriaLabel}
          />
        </div>
      }
    >
      <main className={styles.main} id="legal-document-main" tabIndex={-1}>
        <header className={styles.intro}>
          {documentId !== "about" && <p>{labels.notice}</p>}
          <h1>{document.title}</h1>
          {effectiveDate && <span>{effectiveDate}</span>}
          {document.versionLink && <FanText role="label" as="div">
            <Link className={styles.versionLink} href={document.versionLink.href}>{document.versionLink.label}</Link>
          </FanText>}
          <p>{document.description}</p>
        </header>
        <article className={styles.document} lang={document.lang}>
          {document.sections.map((section) => (
            <section key={section.heading}>
              <h2>{section.heading}</h2>
              {section.table ? (
                <div className={styles.tableScroll}>
                  <table>
                    <thead>
                      <tr>{section.table.head.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr>
                    </thead>
                    <tbody>
                      {section.table.rows.map((row) => (
                        <tr key={row[0]}>
                          {row.map((cell, index) => index === 0
                            ? <th key={index} scope="row" data-label={section.table!.head[index]}>{cell}</th>
                            : <td key={index} data-label={section.table!.head[index]}>{cell}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              {section.items ? (
                <ul>
                  {section.items.map((item) => <li key={item}>{item}</li>)}
                </ul>
              ) : null}
              {section.contact ? (
                <p>
                  {section.contact.before}
                  <a href={`mailto:${section.contact.email}`}>{section.contact.email}</a>
                  {section.contact.after}
                </p>
              ) : null}
            </section>
          ))}
        </article>
      </main>
    </FocusFlowFrame>
  );
}
