import { useEffect } from "react";

export const MARKETING_BASE_URL = "https://stay.spiralworld.in";

export interface PageSeoOptions {
  title: string;
  description: string;
  canonicalPath?: string;
  robots?: "index, follow" | "noindex, nofollow";
}

function upsertMetaTag(attr: "name" | "property", key: string, content: string): void {
  if (typeof document === "undefined") return;
  let tag = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute("content", content);
}

function upsertCanonicalLink(href: string | null): void {
  if (typeof document === "undefined") return;
  const existing = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!href) {
    existing?.remove();
    return;
  }
  if (existing) {
    existing.setAttribute("href", href);
    return;
  }
  const link = document.createElement("link");
  link.setAttribute("rel", "canonical");
  link.setAttribute("href", href);
  document.head.appendChild(link);
}

export function applyPageSeo(options: PageSeoOptions): void {
  if (typeof document === "undefined") return;

  const robotsValue = options.robots || "index, follow";
  const normalizedPath = options.canonicalPath
    ? options.canonicalPath.startsWith("/")
      ? options.canonicalPath
      : `/${options.canonicalPath}`
    : null;
  const canonicalUrl =
    normalizedPath && robotsValue.startsWith("index")
      ? `${MARKETING_BASE_URL}${normalizedPath}`
      : null;

  document.title = options.title;
  upsertMetaTag("name", "description", options.description);
  upsertMetaTag("name", "robots", robotsValue);
  upsertCanonicalLink(canonicalUrl);

  upsertMetaTag("property", "og:site_name", "Spiral Stay");
  upsertMetaTag("property", "og:type", "website");
  upsertMetaTag("property", "og:title", options.title);
  upsertMetaTag("property", "og:description", options.description);
  if (canonicalUrl) {
    upsertMetaTag("property", "og:url", canonicalUrl);
  }
  upsertMetaTag("name", "twitter:card", "summary");
  upsertMetaTag("name", "twitter:title", options.title);
  upsertMetaTag("name", "twitter:description", options.description);
}

export function usePageSeo({
  title,
  description,
  canonicalPath,
  robots,
}: PageSeoOptions): void {
  useEffect(() => {
    applyPageSeo({ title, description, canonicalPath, robots });
  }, [title, description, canonicalPath, robots]);
}
