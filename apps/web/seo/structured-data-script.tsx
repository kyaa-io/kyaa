import { serializeStructuredData } from "./structured-data";

/** One JSON-LD block in the page. The id lets a test and the search-health check find it. */
export function StructuredDataScript({ id, data }: { id: string; data: unknown }) {
  return <script id={id} type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeStructuredData(data) }} />;
}
