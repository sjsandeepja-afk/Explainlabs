import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

type Analysis = {
  document_type?: string;
  title?: string;
  summary?: string;
  medicines?: { name: string; dosage: string; timing: string; duration?: string; purpose?: string }[];
  lab_values?: { name: string; value: string; unit?: string; normal_range?: string; status: string; meaning?: string }[];
  recommendations?: string[];
  warnings?: string[];
};

type Labels = {
  summary: string;
  medicines: string;
  lab: string;
  dosage: string;
  timing: string;
  duration: string;
  purpose: string;
  normal_range: string;
  recommendations: string;
  warnings: string;
  normal: string;
  high: string;
  low: string;
  generated_by: string;
  disclaimer: string;
};

function esc(s: unknown): string {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function statusColor(s: string): string {
  if (s === "high") return "#8A2E2E";
  if (s === "low") return "#8A6112";
  return "#285C42";
}

function buildHtml(analysis: Analysis, languageNative: string, createdAt: string, labels: Labels): string {
  const date = new Date(createdAt).toLocaleDateString(undefined, {
    year: "numeric", month: "long", day: "numeric",
  });
  const meds = (analysis.medicines || [])
    .map(
      (m) => `
      <div class="med">
        <h3>${esc(m.name)}</h3>
        <p><b>${esc(labels.dosage)}:</b> ${esc(m.dosage)}</p>
        <p><b>${esc(labels.timing)}:</b> ${esc(m.timing)}</p>
        ${m.duration ? `<p><b>${esc(labels.duration)}:</b> ${esc(m.duration)}</p>` : ""}
        ${m.purpose ? `<p><b>${esc(labels.purpose)}:</b> ${esc(m.purpose)}</p>` : ""}
      </div>`
    )
    .join("");
  const labs = (analysis.lab_values || [])
    .map(
      (lv) => `
      <div class="lab">
        <div class="lab-head">
          <h3>${esc(lv.name)}</h3>
          <span class="badge" style="color:${statusColor(lv.status)}; border-color:${statusColor(lv.status)}">
            ${esc(lv.status === "high" ? labels.high : lv.status === "low" ? labels.low : labels.normal)}
          </span>
        </div>
        <p class="value">${esc(lv.value)} ${esc(lv.unit || "")}</p>
        ${lv.normal_range ? `<p class="range">${esc(labels.normal_range)}: ${esc(lv.normal_range)}</p>` : ""}
        ${lv.meaning ? `<p class="meaning">${esc(lv.meaning)}</p>` : ""}
      </div>`
    )
    .join("");

  const recs = (analysis.recommendations || []).map((r) => `<li>${esc(r)}</li>`).join("");
  const warns = (analysis.warnings || []).map((w) => `<li>${esc(w)}</li>`).join("");

  return `
  <!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>${esc(analysis.title || "ExplainReports")}</title>
      <style>
        * { box-sizing: border-box; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; color: #1C1917; margin: 0; padding: 32px; }
        .header { border-bottom: 2px solid #2E5A44; padding-bottom: 16px; margin-bottom: 24px; }
        .brand { color: #2E5A44; font-weight: 700; font-size: 14px; letter-spacing: 1px; }
        h1 { font-size: 24px; margin: 4px 0; color: #1C1917; }
        .meta { color: #57534E; font-size: 13px; }
        .section { margin-top: 24px; }
        h2 { font-size: 18px; color: #2E5A44; border-bottom: 1px solid #E7E5E4; padding-bottom: 6px; }
        h3 { font-size: 15px; margin: 0 0 8px 0; }
        p { line-height: 1.55; font-size: 14px; margin: 4px 0; }
        .summary-card { background: #F5F5F4; padding: 16px; border-radius: 8px; font-size: 14px; line-height: 1.6; }
        .med, .lab { background: #FAFAF9; border: 1px solid #E7E5E4; padding: 14px; border-radius: 8px; margin-bottom: 10px; page-break-inside: avoid; }
        .lab-head { display: flex; justify-content: space-between; align-items: center; }
        .badge { display: inline-block; padding: 2px 10px; border: 1px solid; border-radius: 999px; font-weight: 700; font-size: 12px; }
        .value { font-size: 18px; font-weight: 700; margin: 6px 0 4px; }
        .range { font-size: 12px; color: #57534E; margin: 0; }
        .meaning { font-size: 13px; color: #44403C; margin-top: 6px; }
        ul { margin: 6px 0 0 18px; }
        li { margin: 4px 0; font-size: 14px; }
        .warn { background: #FFF1F1; border-left: 4px solid #8A2E2E; padding: 12px 16px; border-radius: 4px; }
        .warn h2 { color: #8A2E2E; border: 0; }
        .footer { margin-top: 32px; padding-top: 16px; border-top: 1px solid #E7E5E4; color: #78716C; font-size: 11px; text-align: center; }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="brand">EXPLAINREPORTS</div>
        <h1>${esc(analysis.title || "Medical Report")}</h1>
        <div class="meta">${esc(date)} · ${esc(languageNative)}</div>
      </div>

      ${
        analysis.summary
          ? `<div class="section">
              <h2>${esc(labels.summary)}</h2>
              <div class="summary-card">${esc(analysis.summary)}</div>
            </div>`
          : ""
      }

      ${
        warns
          ? `<div class="section warn">
              <h2>${esc(labels.warnings)}</h2>
              <ul>${warns}</ul>
            </div>`
          : ""
      }

      ${
        meds
          ? `<div class="section">
              <h2>${esc(labels.medicines)}</h2>
              ${meds}
            </div>`
          : ""
      }

      ${
        labs
          ? `<div class="section">
              <h2>${esc(labels.lab)}</h2>
              ${labs}
            </div>`
          : ""
      }

      ${
        recs
          ? `<div class="section">
              <h2>${esc(labels.recommendations)}</h2>
              <ul>${recs}</ul>
            </div>`
          : ""
      }

      <div class="footer">
        ${esc(labels.generated_by)} · ${esc(labels.disclaimer)}
      </div>
    </body>
  </html>`;
}

export async function shareReportAsPdf(opts: {
  analysis: Analysis;
  languageNative: string;
  createdAt: string;
  labels: Labels;
  fileName?: string;
}): Promise<{ ok: boolean; message?: string }> {
  try {
    const html = buildHtml(opts.analysis, opts.languageNative, opts.createdAt, opts.labels);

    // On web there's no native share — just open print dialog.
    if (Platform.OS === "web") {
      await Print.printAsync({ html });
      return { ok: true };
    }

    const { uri } = await Print.printToFileAsync({ html, base64: false });
    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      return { ok: false, message: "Sharing not available on this device" };
    }
    await Sharing.shareAsync(uri, {
      mimeType: "application/pdf",
      dialogTitle: opts.analysis.title || "MediClear Report",
      UTI: "com.adobe.pdf",
    });
    return { ok: true };
  } catch (e: any) {
    return { ok: false, message: e?.message || "Could not share report" };
  }
}
