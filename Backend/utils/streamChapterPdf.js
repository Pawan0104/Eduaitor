import cloudinary, { applyCloudinaryConfig } from "../middlewares/cloudinary.js";

/**
 * Stream a PDF for in-app viewing (backend proxy, never redirects to Cloudinary PDF URL).
 * - Cloudinary `image/upload` PDFs return HTTP 401 on direct URLs because the account
 *   restricts public PDF delivery. Cloudinary's signed `private_download_url` bypasses
 *   this restriction and returns the real PDF bytes (200 OK).
 * - `raw/upload` and NCERT URLs are fetched directly server-side.
 * - Always serves with Content-Type: application/pdf and Content-Disposition: inline.
 */

const ALLOWED_HOSTS = new Set([
  "ncert.nic.in",
  "www.ncert.nic.in",
  "res.cloudinary.com",
  "api.cloudinary.com",
]);

export const isAllowedPdfUrl = (raw) => {
  try {
    const u = new URL(String(raw));
    if (u.protocol === "http:") {
      // Only allow plain HTTP for local loopback (tests / local dev)
      if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(u.hostname)) {
        return false;
      }
      return true;
    }
    if (u.protocol !== "https:") return false;
    if (ALLOWED_HOSTS.has(u.hostname)) return true;
    if (u.hostname.endsWith(".cloudinary.com")) return true;
    return false;
  } catch {
    return false;
  }
};

export const resolveChapterPdfUrl = (chapter) => {
  if (!chapter) return "";
  if (chapter.pdf?.url) return String(chapter.pdf.url);
  if (chapter.ncertPdfUrl) return String(chapter.ncertPdfUrl);
  return "";
};

const parseCloudinaryPdf = (pdfUrl) => {
  try {
    const u = new URL(String(pdfUrl));
    if (!/(^|\.)cloudinary\.com$/.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/([^/]+)\/(image|raw|video)\/upload\/(?:v\d+\/)?(.+)$/);
    if (!m) return null;
    const [, cloudName, resourceType, rest] = m;
    const extMatch = rest.match(/\.([a-zA-Z0-9]+)$/);
    const format = extMatch ? extMatch[1].toLowerCase() : "pdf";
    const publicIdWithExt = rest;
    const publicIdNoExt = extMatch
      ? rest.slice(0, rest.length - extMatch[0].length)
      : rest;
    return { cloudName, resourceType, publicIdWithExt, publicIdNoExt, format };
  } catch {
    return null;
  }
};

/**
 * Resolve a fetchable URL that actually returns PDF bytes (not Cloudinary's 401 page).
 */
export const resolveDeliverablePdfUrl = (pdfUrl, publicId) => {
  const parsed = parseCloudinaryPdf(pdfUrl);
  if (!parsed) return pdfUrl;

  // Raw uploads are publicly deliverable and work directly.
  if (parsed.resourceType === "raw" || parsed.resourceType === "video") {
    return pdfUrl;
  }

  // image/upload PDFs are blocked with 401 on public delivery URLs.
  // private_download_url uses the admin API with a valid signature to fetch the bytes.
  applyCloudinaryConfig();
  // Strip any trailing extension from the supplied public_id so we never
  // double-append the format when building private_download_url.
  const cleanPid = String(publicId || parsed.publicIdNoExt || "")
    .replace(/\.[a-zA-Z0-9]+$/, "");
  const pid = cleanPid || parsed.publicIdNoExt;
  if (!pid) return pdfUrl;
  try {
    return cloudinary.utils.private_download_url(pid, parsed.format || "pdf", {
      resource_type: parsed.resourceType || "image",
      type: "upload",
      attachment: false,
    });
  } catch {
    return pdfUrl;
  }
};

const safePdfFileName = (name, fallback = "document.pdf") => {
  const base = String(name || fallback)
    .split(/[\\/]/).pop()
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .trim();
  const withExt = base.toLowerCase().endsWith(".pdf") ? base : `${base || "document"}.pdf`;
  return withExt || fallback;
};

/**
 * @param {import('express').Response} res
 * @param {string} pdfUrl
 * @param {{ publicId?: string, fileName?: string, download?: boolean }} [opts]
 */
export const streamPdfFromUrl = async (res, pdfUrl, opts = {}) => {
  const fetchUrl = resolveDeliverablePdfUrl(pdfUrl, opts.publicId);
  if (!fetchUrl || !isAllowedPdfUrl(fetchUrl)) {
    res.status(400).json({
      success: false,
      message: "PDF URL is missing or not allowed",
    });
    return;
  }

  let upstream = await fetch(fetchUrl, {
    headers: {
      "User-Agent": "EduaitorSyllabusViewer/1.0",
      Accept: "application/pdf,*/*",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(90000),
  });

  // Fallback: if the signed URL didn't return PDF bytes, try the direct storage URL.
  if (!upstream.ok && pdfUrl && pdfUrl !== fetchUrl) {
    try {
      const alt = await fetch(pdfUrl, {
        headers: { "User-Agent": "EduaitorSyllabusViewer/1.0", Accept: "application/pdf,*/*" },
        redirect: "follow",
        signal: AbortSignal.timeout(90000),
      });
      if (alt.ok) upstream = alt;
    } catch { /* ignore */ }
  }

  const contentLength = Number(upstream.headers.get("content-length") || 0);
  const MAX_BYTES = 60 * 1024 * 1024;
  if (contentLength && contentLength > MAX_BYTES) {
    res.status(413).json({
      success: false,
      message: "PDF is too large to stream (max 60MB)",
    });
    return;
  }

  if (!upstream.ok) {
    res.status(upstream.status === 404 ? 404 : 502).json({
      success: false,
      message: `Could not fetch PDF from storage (${upstream.status})`,
    });
    return;
  }

  const buf = Buffer.from(await upstream.arrayBuffer());
  const isPdfBytes = buf.length > 4 && buf.subarray(0, 4).toString("latin1") === "%PDF";
  if (buf.length > MAX_BYTES) {
    res.status(413).json({
      success: false,
      message: "PDF is too large to stream (max 60MB)",
    });
    return;
  }
  if (!isPdfBytes) {
    res.status(502).json({
      success: false,
      message: "Stored file could not be read as a PDF",
    });
    return;
  }

  const disposition = opts.download ? "attachment" : "inline";
  const fileName = safePdfFileName(opts.fileName);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `${disposition}; filename="${fileName}"`);
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("Content-Length", buf.length);
  res.status(200).end(buf);
};
