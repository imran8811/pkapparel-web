import type { Metadata } from "next";

/**
 * The retail page: the only page visitors from Pakistan see (proxy.ts sends them here from every other address; owner
 * decision 2026-12-01). Empty for now. Kept out of search results and the sitemap.
 */
export const metadata: Metadata = {
  title: "Retail",
  robots: { index: false, follow: false },
};

export default function RetailPage() {
  return <main className="flex-1" />;
}
