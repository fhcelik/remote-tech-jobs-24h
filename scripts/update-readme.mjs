// Writes README.md from the public Past24h jobs feed: remote jobs whose employer publication time is inside the last 24 hours.
// One GET request per run, no secret, no database. If the request fails, README.md is left as it is and the script exits 1.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const FEED = "https://past24hjobs.com/api/jobs?" + new URLSearchParams({ workplaceType: "REMOTE", page: "1", limit: "50" });
const SITE = "https://past24hjobs.com";
const MAX_ROWS = 50;
const WINDOW_MS = 24 * 60 * 60 * 1000;
const README = join(dirname(fileURLToPath(import.meta.url)), "..", "README.md");

const cell = (value) => String(value ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|").trim() || "—";
const safeUrl = (value) => {
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null; } catch { return null; }
};
const utcStamp = (date) => date.toISOString().replace("T", " ").slice(0, 16) + " UTC";

export function buildReadme(jobs, now = new Date()) {
  const rows = jobs.map((job) => {
    const link = safeUrl(job.originalUrl) ?? safeUrl(job.applicationUrl);
    return `| ${cell(job.title)} | ${cell(job.company?.name)} ([Full feed](${SITE})) | ${cell(job.location)} | ${utcStamp(new Date(job.freshness.publishedAt))} | ${link ? `[Posting](${link})` : "—"} |`;
  });
  const table = rows.length
    ? ["| Title | Company | Location | Posted | Employer posting |", "|---|---|---|---|---|", ...rows].join("\n")
    : "No remote tech jobs were posted in the last 24 hours at this update.";
  return [
    "# Remote tech jobs posted in the last 24 hours",
    "",
    `[past24hjobs.com](${SITE})`,
    "",
    "Remote IT jobs posted in the last 24 hours, each linking to the employer's own posting. Updated every morning.",
    "",
    `Updated: ${now.toISOString().slice(0, 10)} (UTC)`,
    "",
    table,
    "",
    `[past24hjobs.com](${SITE}): full feed and daily email`,
    "",
  ].join("\n");
}

export function selectJobs(body, now = new Date()) {
  const jobs = Array.isArray(body?.jobs) ? body.jobs : [];
  return jobs
    .filter((job) => job?.workplaceType === "REMOTE" && job.freshness?.tier === "VERIFIED" && job.freshness.publishedAt)
    .filter((job) => {
      const at = Date.parse(job.freshness.publishedAt);
      return Number.isFinite(at) && at <= now.getTime() && now.getTime() - at <= WINDOW_MS;
    })
    .slice(0, MAX_ROWS);
}

async function main() {
  const response = await fetch(FEED, { headers: { "user-agent": "freshjobs-remote-digest/1.0", accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Feed answered HTTP ${response.status}; README.md was not changed.`);
  const jobs = selectJobs(await response.json());
  await writeFile(README, buildReadme(jobs), "utf8");
  console.log(`README.md written with ${jobs.length} rows.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
}
