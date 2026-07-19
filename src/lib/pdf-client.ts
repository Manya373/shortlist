"use client";

/**
 * Client-side PDF report generator (jsPDF).
 * Runs in the browser AFTER unlock — the full report JSON is already in
 * memory, so no server round-trip, works fine on Vercel.
 *
 * Install:  npm i jspdf
 */
import { jsPDF } from "jspdf";
import type { FreeReport, ScanResult } from "./types";

const TEAL: [number, number, number] = [20, 160, 135];
const INK: [number, number, number] = [22, 28, 38];
const MUTED: [number, number, number] = [110, 120, 135];
const RED: [number, number, number] = [200, 70, 70];
const GREEN: [number, number, number] = [30, 150, 90];
const AMBER: [number, number, number] = [200, 130, 30];

const M = 48; // page margin (pt)
const W = 595.28; // A4 width
const H = 841.89; // A4 height
const CW = W - M * 2; // content width

export function downloadReportPdf(
  free: FreeReport,
  full: ScanResult,
  opts: { field: string; roleType: string }
) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  let y = 0;

  const pageBreak = (need = 60) => {
    if (y + need > H - M) {
      doc.addPage();
      y = M;
    }
  };

  const heading = (t: string) => {
    pageBreak(70);
    y += 20;
    doc.setDrawColor(...TEAL);
    doc.setLineWidth(2);
    doc.line(M, y, M + 26, y);
    y += 16;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(...INK);
    doc.text(t, M, y);
    y += 14;
  };

  const para = (
    t: string,
    size = 10.5,
    color: [number, number, number] = INK,
    style: "normal" | "bold" = "normal",
    indent = 0
  ) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(t, CW - indent);
    for (const line of lines) {
      pageBreak(16);
      doc.text(line, M + indent, y);
      y += size * 1.42;
    }
  };

  // ---------- Header band ----------
  doc.setFillColor(14, 19, 26);
  doc.rect(0, 0, W, 96, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("Shortlist — Full Resume Report", M, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(51, 226, 192);
  const meta = `${opts.field === "engineering" ? "Engineering" : "Non-Engineering"} · ${
    opts.roleType === "internship" ? "Internship" : "Full-time job"
  } · Generated ${new Date().toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
  doc.text(meta, M, 62);
  doc.setTextColor(160, 170, 185);
  doc.text("See your resume the way the bot sees it.", M, 78);
  y = 96 + 30;

  // ---------- Score summary ----------
  doc.setFont("helvetica", "bold");
  doc.setFontSize(34);
  const sc = free.matchScore;
  doc.setTextColor(...(sc >= 75 ? GREEN : sc >= 50 ? AMBER : RED));
  doc.text(`${sc}`, M, y);
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  doc.text("MATCH SCORE", M, y + 14);

  const subs: [string, number][] = [
    ["Keywords", free.subScores.keywords],
    ["Formatting", free.subScores.formatting],
    ["Relevance", free.subScores.relevance],
  ];
  let sy = y - 24;
  const bx = M + 150;
  const bw = CW - 150 - 40;
  subs.forEach(([label, v]) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...INK);
    doc.text(label, bx, sy + 8);
    doc.setFillColor(230, 234, 240);
    doc.roundedRect(bx + 70, sy, bw - 70, 8, 4, 4, "F");
    doc.setFillColor(...TEAL);
    doc.roundedRect(bx + 70, sy, Math.max(8, ((bw - 70) * v) / 100), 8, 4, 4, "F");
    doc.setTextColor(...MUTED);
    doc.text(`${v}`, bx + bw + 8, sy + 8);
    sy += 20;
  });
  y += 34;

  para(free.verdict, 11.5, INK, "bold");
  if (free.strengths.length) {
    para("Strengths: " + free.strengths.join("  ·  "), 10, GREEN);
  }

  // ---------- Matched keywords ----------
  heading("Keywords found in your resume");
  para(
    full.matchedKeywords.length ? full.matchedKeywords.join("  ·  ") : "No strong matches found.",
    10.5,
    GREEN
  );

  // ---------- Missing keywords ----------
  heading("Missing keywords — add these");
  para(
    full.missingKeywords.length
      ? full.missingKeywords.join("  ·  ")
      : "Nothing critical missing. Good coverage.",
    10.5,
    AMBER,
    "bold"
  );
  para(
    "Work each of these into your resume only where you genuinely have the skill — inside project bullets, skills section, or coursework. Never keyword-stuff.",
    9,
    MUTED
  );

  // ---------- ATS issues ----------
  heading("ATS & formatting fixes");
  if (full.atsIssues.length === 0) para("No blocking ATS issues found.", 10.5);
  full.atsIssues.forEach((x, i) => {
    para(`${i + 1}.  ${x}`, 10.5);
    y += 3;
  });

  // ---------- Rewrites ----------
  heading("Rewrite these bullets");
  full.rewrites.forEach((rw) => {
    pageBreak(80);
    para("BEFORE", 8, MUTED, "bold");
    para(rw.before, 10, RED);
    y += 2;
    para("AFTER", 8, MUTED, "bold");
    para(rw.after, 10, GREEN);
    y += 10;
  });

  // ---------- Skill prep ----------
  heading("Skills to prepare");
  full.skillPrep.forEach((s) => {
    para(`${s.skill}`, 10.5, INK, "bold");
    para(s.plan, 10, MUTED, "normal", 12);
    y += 4;
  });

  // ---------- Roles + links ----------
  heading(
    opts.roleType === "internship"
      ? "Internships you should apply to"
      : "Roles you should apply to"
  );
  full.jobRoles.forEach((j) => {
    pageBreak(70);
    para(j.title, 11, INK, "bold");
    para(j.whyFit, 9.5, MUTED);
    const q = encodeURIComponent(j.query || j.title);
    const slug = (j.query || j.title)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-");
    const links: [string, string][] =
      opts.roleType === "internship"
        ? [
            ["Internshala", `https://internshala.com/internships/keywords-${slug}`],
            ["LinkedIn", `https://www.linkedin.com/jobs/search/?keywords=${q}%20internship&location=India`],
            ["Indeed", `https://in.indeed.com/jobs?q=${q}+internship&l=India`],
          ]
        : [
            ["LinkedIn", `https://www.linkedin.com/jobs/search/?keywords=${q}&location=India`],
            ["Naukri", `https://www.naukri.com/${slug}-jobs`],
            ["Indeed", `https://in.indeed.com/jobs?q=${q}&l=India`],
          ];
    doc.setFontSize(9.5);
    let lx = M;
    links.forEach(([name, url]) => {
      doc.setTextColor(...TEAL);
      doc.setFont("helvetica", "bold");
      doc.textWithLink(`${name} ->`, lx, y, { url });
      lx += doc.getTextWidth(`${name} ->`) + 22;
    });
    y += 22;
  });

  // ---------- Footer on every page ----------
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`Shortlist · ATS resume report · page ${p}/${pages}`, M, H - 24);
  }

  doc.save("shortlist-resume-report.pdf");
}