"use client";

import { useState, useRef, useCallback } from "react";
import type { FreeReport, ScanResult } from "@/lib/types";
import { downloadReportPdf } from "@/lib/pdf-client";

declare global {
  interface Window {
    Razorpay?: any;
  }
}

type View = "input" | "scanning" | "results" | "error";
type Field = "engineering" | "non-engineering";
type RoleType = "job" | "internship";

const SCAN_MSGS = [
  "Extracting keywords & matching against the role",
  "Checking formatting an ATS can actually parse",
  "Scoring relevance to the job description",
  "Finding your gaps and matching roles",
];

export default function Home() {
  const [view, setView] = useState<View>("input");
  const [field, setField] = useState<Field>("engineering");
  const [roleType, setRoleType] = useState<RoleType>("job");
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [showPaste, setShowPaste] = useState(false);
  const [resumeText, setResumeText] = useState("");
  const [jd, setJd] = useState("");
  const [hot, setHot] = useState(false);
  const [scanMsg, setScanMsg] = useState(SCAN_MSGS[0]);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [free, setFree] = useState<FreeReport | null>(null);
  const [full, setFull] = useState<ScanResult | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [paying, setPaying] = useState(false);
  const [errMsg, setErrMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // Price shown in UI. The REAL price is decided server-side from the
  // session's field — this is display only.
  const priceRs = field === "engineering" ? 49 : 39;

  const readFile = useCallback((f: File) => {
    if (f.type !== "application/pdf") {
      alert("Please upload a PDF resume.");
      return;
    }
    const r = new FileReader();
    r.onload = () => {
      setPdfBase64((r.result as string).split(",")[1]);
      setPdfName(f.name);
    };
    r.readAsDataURL(f);
  }, []);

  async function runScan() {
    if (!pdfBase64 && !resumeText.trim()) {
      alert("Add your resume — upload a PDF or paste the text.");
      return;
    }
    if (!jd.trim()) {
      alert("Paste the job description you're targeting.");
      return;
    }
    setView("scanning");
    let i = 0;
    setScanMsg(SCAN_MSGS[0]);
    const timer = setInterval(() => {
      i = (i + 1) % SCAN_MSGS.length;
      setScanMsg(SCAN_MSGS[i]);
    }, 1400);

    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jd: jd.trim(),
          field,
          roleType,
          resumeText: pdfBase64 ? undefined : resumeText.trim(),
          resumePdfBase64: pdfBase64 ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Scan failed");
      setSessionId(data.sessionId);
      setFree(data.free);
      setFull(null);
      setUnlocked(false);
      setView("results");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e: any) {
      setErrMsg(e.message || "Something broke. Try again.");
      setView("error");
    } finally {
      clearInterval(timer);
    }
  }

  async function pay() {
    if (!sessionId) return;
    setPaying(true);
    try {
      const res = await fetch("/api/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
      const data = await res.json();
      if (data.alreadyPaid) {
        await fetchReport();
        return;
      }
      if (!res.ok) throw new Error(data.error || "Could not start payment");
      if (!window.Razorpay) throw new Error("Payment SDK not loaded — refresh and retry");

      const rzp = new window.Razorpay({
        key: data.keyId,
        order_id: data.orderId,
        amount: data.amount,
        currency: data.currency,
        name: "Shortlist",
        description: "Full resume report",
        theme: { color: "#33e2c0" },
        handler: async (resp: any) => {
          await fetchReport({
            razorpay_order_id: resp.razorpay_order_id,
            razorpay_payment_id: resp.razorpay_payment_id,
            razorpay_signature: resp.razorpay_signature,
          });
        },
        modal: { ondismiss: () => setPaying(false) },
      });
      rzp.on("payment.failed", () => {
        setPaying(false);
        alert("Payment failed. Please try again.");
      });
      rzp.open();
    } catch (e: any) {
      setPaying(false);
      alert(e.message || "Payment could not start.");
    }
  }

  async function fetchReport(sig?: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) {
    if (!sessionId) return;
    try {
      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, ...(sig || {}) }),
      });
      const data = await res.json();
      if (res.ok && data.full) {
        setFull(data.full);
        setUnlocked(true);
      } else if (res.status === 402) {
        alert("We haven't received the payment yet. If you paid, wait a few seconds and tap unlock again.");
      } else {
        throw new Error(data.error || "Could not fetch report");
      }
    } catch (e: any) {
      alert(e.message || "Could not fetch your report.");
    } finally {
      setPaying(false);
    }
  }

  function reset() {
    setView("input");
    setPdfBase64(null);
    setPdfName(null);
    setResumeText("");
    setJd("");
    setSessionId(null);
    setFree(null);
    setFull(null);
    setUnlocked(false);
    if (fileRef.current) fileRef.current.value = "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const score = free?.matchScore ?? 0;
  const scoreColor =
    score >= 75 ? "var(--green)" : score >= 50 ? "var(--amber)" : "var(--red)";
  const C = 465;

  // Job link builder — internship-aware.
  function jobLinks(j: { title: string; query: string }) {
    const q = encodeURIComponent(j.query || j.title);
    const slug = (j.query || j.title)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-");
    if (roleType === "internship") {
      return [
        ["Internshala", `https://internshala.com/internships/keywords-${slug}`],
        ["LinkedIn", `https://www.linkedin.com/jobs/search/?keywords=${q}%20internship&location=India`],
        ["Indeed", `https://in.indeed.com/jobs?q=${q}+internship&l=India`],
      ] as const;
    }
    return [
      ["LinkedIn", `https://www.linkedin.com/jobs/search/?keywords=${q}&location=India`],
      ["Naukri", `https://www.naukri.com/${slug}-jobs`],
      ["Indeed", `https://in.indeed.com/jobs?q=${q}&l=India`],
    ] as const;
  }

  return (
    <div className="wrap">
      <header>
        <div className="brand">
          <div className="logo" />
          <div>
            <h1>Shortlist</h1>
            <span>See your resume the way the bot sees it.</span>
          </div>
        </div>
        <div className="pill">ATS scan · full report from ₹39</div>
      </header>

      {/* INPUT */}
      {view === "input" && (
        <div className="card">
          <p className="label">1 · What are you applying for?</p>
          <div className="seg">
            <button
              className={field === "engineering" ? "on" : ""}
              onClick={() => setField("engineering")}
            >
              Engineering / Tech
              <small>B.Tech, IT, data, core · report ₹49</small>
            </button>
            <button
              className={field === "non-engineering" ? "on" : ""}
              onClick={() => setField("non-engineering")}
            >
              Non-Engineering
              <small>Commerce, arts, mgmt, design · report ₹39</small>
            </button>
          </div>
          <div style={{ height: 10 }} />
          <div className="seg">
            <button
              className={roleType === "job" ? "on" : ""}
              onClick={() => setRoleType("job")}
            >
              Full-time job
            </button>
            <button
              className={roleType === "internship" ? "on" : ""}
              onClick={() => setRoleType("internship")}
            >
              Internship
            </button>
          </div>

          <div style={{ height: 20 }} />
          <p className="label">2 · Your resume</p>
          <div
            className={`drop${hot ? " hot" : ""}`}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setHot(true);
            }}
            onDragLeave={() => setHot(false)}
            onDrop={(e) => {
              e.preventDefault();
              setHot(false);
              if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]);
            }}
          >
            <div className="di">📄</div>
            <b>Drop your resume PDF here</b>
            <small>or tap to browse · PDF works best</small>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            hidden
            onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])}
          />
          {pdfName && (
            <div>
              <span className="filechip">
                📄 {pdfName}{" "}
                <span
                  className="x"
                  onClick={() => {
                    setPdfBase64(null);
                    setPdfName(null);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                >
                  ✕
                </span>
              </span>
            </div>
          )}
          <button className="linkbtn" onClick={() => setShowPaste((s) => !s)}>
            {showPaste ? "…or upload a PDF instead" : "…or paste resume text instead"}
          </button>
          {showPaste && (
            <textarea
              placeholder="Paste your resume text here"
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
              style={{ marginTop: 6 }}
            />
          )}

          <div style={{ height: 20 }} />
          <p className="label">3 · Target {roleType === "internship" ? "internship" : "job"} description</p>
          <textarea
            placeholder={
              roleType === "internship"
                ? "Paste the internship description (or role + key requirements) you're applying for…"
                : "Paste the job description (or the role + key requirements) you're applying for…"
            }
            value={jd}
            onChange={(e) => setJd(e.target.value)}
          />

          <div style={{ height: 16 }} />
          <button className="cta" onClick={runScan}>
            Scan my resume →
          </button>
          <div className="note">🔒 Your resume is analyzed, not stored</div>
        </div>
      )}

      {/* SCANNING */}
      {view === "scanning" && (
        <div className="card">
          <div className="scandoc" />
          <div className="scanmsg">
            Reading your resume like an ATS…
            <small>{scanMsg}</small>
          </div>
        </div>
      )}

      {/* RESULTS */}
      {view === "results" && free && (
        <>
          <div className="card">
            <div className="scoreRow">
              <div className="gaugeWrap">
                <div className="gauge">
                  <svg width="170" height="170" viewBox="0 0 170 170">
                    <circle cx="85" cy="85" r="74" fill="none" stroke="#1a212c" strokeWidth="14" />
                    <circle
                      cx="85"
                      cy="85"
                      r="74"
                      fill="none"
                      stroke={scoreColor}
                      strokeWidth="14"
                      strokeLinecap="round"
                      strokeDasharray={C}
                      strokeDashoffset={C - (C * score) / 100}
                      style={{ transition: "stroke-dashoffset 1s ease" }}
                    />
                  </svg>
                  <div className="num">
                    <b>{score}</b>
                    <small>match</small>
                  </div>
                </div>
              </div>
              <div>
                <p className="verdict">{free.verdict}</p>
                <div className="subs">
                  {(["keywords", "formatting", "relevance"] as const).map((k) => (
                    <div className="sub" key={k}>
                      <span style={{ textTransform: "capitalize" }}>{k}</span>
                      <span className="bar">
                        <i style={{ width: `${free.subScores[k]}%` }} />
                      </span>
                      <span className="v">{free.subScores[k]}</span>
                    </div>
                  ))}
                </div>
                <div className="strengths">
                  {free.strengths.map((s, i) => (
                    <span className="chip good" key={i}>
                      ✓ {s}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <p className="sectiontitle">
              Keyword match <span className="tag free">Free</span>
            </p>
            <div className="strengths">
              {free.matchedKeywords.length ? (
                free.matchedKeywords.map((k, i) => (
                  <span className="chip good" key={i}>
                    {k}
                  </span>
                ))
              ) : (
                <span className="chip">No strong matches found</span>
              )}
            </div>
            {free.missingCount > 0 && (
              <div style={{ marginTop: 14, fontSize: 13.5, color: "var(--muted)" }}>
                🔒{" "}
                <b style={{ color: "var(--amber)" }}>
                  {free.missingCount} important keywords
                </b>{" "}
                from this JD are missing — unlock the full report to see exactly which.
              </div>
            )}
          </div>

          {/* Download card — appears once unlocked */}
          {unlocked && full && (
            <div className="card dlcard">
              <div>
                <p className="sectiontitle" style={{ margin: 0 }}>
                  Your report is unlocked ✓
                </p>
                <p style={{ color: "var(--muted)", fontSize: 13, margin: "5px 0 0" }}>
                  Save the full PDF — corrections, rewrites, skill plan and live{" "}
                  {roleType === "internship" ? "internship" : "job"} links inside.
                </p>
              </div>
              <button
                className="paybtn"
                style={{ width: "auto", padding: "13px 22px" }}
                onClick={() => downloadReportPdf(free, full, { field, roleType })}
              >
                ⬇ Download PDF report
              </button>
            </div>
          )}

          {/* PREMIUM */}
          <div className={`card premwrap${unlocked ? "" : " locked"}`}>
            <div className="premium-inner">
              <p className="sectiontitle">
                Missing keywords <span className="tag pro">Full report</span>
              </p>
              <div className="strengths">
                {(full?.missingKeywords ?? placeholder(6)).map((k, i) => (
                  <span className="chip miss" key={i}>
                    {k}
                  </span>
                ))}
              </div>

              <div style={{ height: 22 }} />
              <p className="sectiontitle">
                ATS &amp; formatting fixes <span className="tag pro">Full report</span>
              </p>
              <ul className="premlist">
                {(full?.atsIssues ?? placeholder(3)).map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>

              <div style={{ height: 22 }} />
              <p className="sectiontitle">
                Rewrite these bullets <span className="tag pro">Full report</span>
              </p>
              {(full?.rewrites ?? [{ before: "Sample weak bullet", after: "Sample rewrite" }]).map(
                (rw, i) => (
                  <div className="rewrite" key={i}>
                    <div className="r">Before</div>
                    <div className="before">{rw.before}</div>
                    <div className="r">After</div>
                    <div className="after">{rw.after}</div>
                  </div>
                )
              )}

              <div style={{ height: 22 }} />
              <p className="sectiontitle">
                Skills to prepare <span className="tag pro">Full report</span>
              </p>
              <ul className="premlist">
                {(full?.skillPrep ?? [{ skill: "Sample", plan: "prep plan" }]).map((s, i) => (
                  <li key={i}>
                    <b>{s.skill}</b> — {s.plan}
                  </li>
                ))}
              </ul>

              <div style={{ height: 22 }} />
              <p className="sectiontitle">
                {roleType === "internship" ? "Internships" : "Roles"} you should apply to{" "}
                <span className="tag pro">Full report</span>
              </p>
              {(full?.jobRoles ?? [{ title: "Sample role", whyFit: "why it fits", query: "role" }]).map(
                (j, i) => (
                  <div className="jobcard" key={i}>
                    <h4>{j.title}</h4>
                    <p>{j.whyFit}</p>
                    <div className="joblinks">
                      {jobLinks(j).map(([name, url]) => (
                        <a key={name} target="_blank" rel="noopener noreferrer" href={url}>
                          {name} ↗
                        </a>
                      ))}
                    </div>
                  </div>
                )
              )}
            </div>

            {!unlocked && (
              <div className="paywall">
                <div className="paycard">
                  <div className="price">
                    ₹{free.priceRupees ?? priceRs} <s>₹99</s>
                  </div>
                  <h3>Unlock your full report</h3>
                  <p>
                    Exact missing keywords, ATS fixes, bullet rewrites, a skill-prep
                    plan, matching {roleType === "internship" ? "internships" : "roles"} with
                    live links — plus a downloadable PDF of everything.
                  </p>
                  <button className="paybtn" onClick={pay} disabled={paying}>
                    {paying ? "Opening payment…" : `Pay ₹${free.priceRupees ?? priceRs} & unlock`}
                  </button>
                  <div className="demohint">
                    Secure UPI / card via Razorpay. Report + PDF unlock automatically
                    once payment is confirmed.
                  </div>
                </div>
              </div>
            )}
          </div>

          <button className="restart" onClick={reset}>
            ↺ Scan another resume
          </button>
        </>
      )}

      {/* ERROR */}
      {view === "error" && (
        <div className="card errbox">
          <b>Scan didn&apos;t go through.</b>
          <p style={{ color: "var(--muted)", fontSize: 14, margin: "8px 0 0" }}>{errMsg}</p>
          <button className="restart" onClick={reset}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}

// Blurred filler shown behind the paywall before unlock.
function placeholder(n: number): string[] {
  return Array.from({ length: n }, () => "••••••••••");
}