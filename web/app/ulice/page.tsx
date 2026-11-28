import type { Metadata } from "next";
import { AllPlaces } from "@/components/all-places";
import { allPlacesPage } from "@/lib/data-pages";
import { pageData } from "@/lib/page-cache";
import { pageMetadata } from "@/lib/share";
import { ALL_PLACES } from "@/lib/static-pages";
import { SITE_TOPICS } from "@/lib/topics";

export const metadata: Metadata = pageMetadata({
  path: ALL_PLACES.path,
  title: ALL_PLACES.text,
  description: `Wszystkie ulice Lubaczowa i wsie gminy Lubaczów w jednym miejscu. Wybierz swoją i sprawdź ${SITE_TOPICS}.`,
});

/**
 * Every place search can find, as plain links: for people who would rather
 * browse, and for search engines. The town's streets by first
 * letter (Polish order), then the villages, each a link, with their streets
 * under it if they have any. Its only client JS is next/link's prefetch on
 * intent (components/place-link.tsx).
 *
 * Prerendered from the search index, as the sitemap, the same places,
 * re-rendered with the dataset (its tag, lib/page-cache.ts).
 */
export default async function AllPlacesPage() {
  const { view: list } = await pageData(allPlacesPage);
  return <AllPlaces list={list} />;
}
