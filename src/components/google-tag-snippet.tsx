import { isMeasurementId } from "@/lib/google/events";

// Balise Google (gtag.js) rendue côté serveur dans le HTML de la boutique.
// Uniquement les identifiants choisis par LE marchand de cette boutique : son tag GA4 (G-…)
// et/ou son tag Google Ads (AW-…). Les page_view sont envoyés par <StoreTracking>.
export function GoogleTagSnippet({ measurementId, adsTagId }: { measurementId: string | null; adsTagId: string | null }) {
  const ga4 = measurementId && isMeasurementId(measurementId) ? measurementId : null;
  const ads = adsTagId && /^AW-\d{6,15}$/.test(adsTagId) ? adsTagId : null;
  const primary = ga4 ?? ads;
  if (!primary) return null;
  const code = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
gtag('js',new Date());
${ga4 ? `gtag('config','${ga4}',{send_page_view:false});` : ""}
${ads ? `gtag('config','${ads}');` : ""}`;
  return (
    <>
      <script async src={`https://www.googletagmanager.com/gtag/js?id=${primary}`} />
      <script dangerouslySetInnerHTML={{ __html: code }} />
    </>
  );
}
