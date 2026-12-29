import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const SITEMAP_PATHS = [
  path.join(rootDir, "public", "sitemap.xml"),
];
const ROBOTS_PATHS = [
  path.join(rootDir, "public", "robots.txt"),
];

const EXPECTED_PUBLIC_URLS = [
  "https://stay.spiralworld.in/",
  "https://stay.spiralworld.in/legal/privacy",
  "https://stay.spiralworld.in/legal/terms",
];

const FORBIDDEN_URL_PREFIXES = [
  "/login",
  "/register",
  "/dashboard",
  "/tenant",
  "/super-admin",
  "/pay",
  "/unauthorized",
  "/about",
];

test("SEO Sitemap — public/sitemap.xml is valid XML containing strictly canonical stay.spiralworld.in public URLs", () => {
  for (const filePath of SITEMAP_PATHS) {
    assert.ok(existsSync(filePath), `Missing sitemap at ${filePath}`);
    const xml = readFileSync(filePath, "utf8").trim();

    assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    assert.match(xml, /<\/urlset>$/);

    const locs = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1].trim());
    assert.equal(locs.length, EXPECTED_PUBLIC_URLS.length);
    assert.deepEqual(locs, EXPECTED_PUBLIC_URLS);

    // Every <loc> must use HTTPS on stay.spiralworld.in, no duplicates, no private routes, XML-safe
    assert.equal(new Set(locs).size, locs.length, "Duplicate URLs found in sitemap.xml");
    for (const loc of locs) {
      const u = new URL(loc);
      assert.equal(u.protocol, "https:");
      assert.equal(u.host, "stay.spiralworld.in");
      assert.equal(loc.includes("&") && !loc.includes("&amp;"), false);
      for (const bad of FORBIDDEN_URL_PREFIXES) {
        assert.equal(
          u.pathname === bad || u.pathname.startsWith(`${bad}/`),
          false,
          `Forbidden route in sitemap.xml: ${loc}`
        );
      }
    }
  }
});

test("SEO Robots — public/robots.txt allows public crawling, disallows private routes, and links canonical sitemap", () => {
  for (const filePath of ROBOTS_PATHS) {
    assert.ok(existsSync(filePath), `Missing robots.txt at ${filePath}`);
    const txt = readFileSync(filePath, "utf8");
    assert.match(txt, /^User-agent:\s*\*/m);
    assert.match(txt, /^Allow:\s*\/$/m);
    assert.equal(/^Disallow:\s*\/$/m.test(txt), false, "robots.txt must not block entire site");
    assert.match(txt, /^Disallow:\s*\/dashboard/m);
    assert.match(txt, /^Disallow:\s*\/tenant/m);
    assert.match(txt, /^Disallow:\s*\/super-admin/m);
    assert.match(txt, /^Disallow:\s*\/login/m);
    assert.match(txt, /^Disallow:\s*\/register/m);
    assert.match(txt, /^Disallow:\s*\/pay\//m);
    assert.match(txt, /^Sitemap:\s*https:\/\/stay\.spiralworld\.in\/sitemap\.xml$/m);
  }
});

test("SEO Routing & Metadata — vercel.json, vite.config.ts, index.html, and routes preserve XML/text delivery and noindex boundaries", () => {
  const vercelCfg = JSON.parse(readFileSync(path.join(rootDir, "vercel.json"), "utf8")) as {
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    rewrites: Array<{ source: string; destination: string }>;
  };
  assert.ok(
    vercelCfg.rewrites.some((r) => r.source.includes("sitemap") && r.source.includes("robots")),
    "vercel.json rewrite must exclude sitemap.xml and robots.txt"
  );
  const sitemapHeaders = vercelCfg.headers.find((h) => h.source === "/sitemap.xml");
  assert.ok(
    sitemapHeaders?.headers.some(
      (h) => h.key === "Content-Type" && h.value.includes("application/xml")
    ),
    "vercel.json must serve /sitemap.xml with application/xml Content-Type"
  );
  const robotsHeaders = vercelCfg.headers.find((h) => h.source === "/robots.txt");
  assert.ok(
    robotsHeaders?.headers.some(
      (h) => h.key === "Content-Type" && h.value.includes("text/plain")
    ),
    "vercel.json must serve /robots.txt with text/plain Content-Type"
  );

  const viteSrc = readFileSync(path.join(rootDir, "vite.config.ts"), "utf8");
  assert.match(viteSrc, /sitemap/);
  assert.match(viteSrc, /robots/);

  const htmlSrc = readFileSync(path.join(rootDir, "index.html"), "utf8");
  assert.match(htmlSrc, /rel="canonical"\s+href="https:\/\/stay\.spiralworld\.in\/"/);
  assert.match(htmlSrc, /name="robots"\s+content="index, follow"/);
  assert.match(htmlSrc, /name="description"/);
  assert.match(htmlSrc, /property="og:title"/);

  const seoSrc = readFileSync(path.join(rootDir, "src/utils/seo.ts"), "utf8");
  assert.ok(seoSrc.includes("https://stay.spiralworld.in"));

  const loginSrc = readFileSync(path.join(rootDir, "src/pages/Login.tsx"), "utf8");
  const dashSrc = readFileSync(path.join(rootDir, "src/layouts/DashboardLayout.tsx"), "utf8");
  const tenantSrc = readFileSync(path.join(rootDir, "src/pages/TenantPortal.tsx"), "utf8");
  const adminSrc = readFileSync(path.join(rootDir, "src/pages/SuperAdminConsole.tsx"), "utf8");
  for (const s of [loginSrc, dashSrc, tenantSrc, adminSrc]) {
    assert.match(s, /noindex,\s*nofollow/);
  }
});
