import Link from "next/link";
import { PageHead } from "@/components/page-head";
import {
  type ListedPlace,
  localityAnchor,
  type PlaceList,
  placePath,
} from "@/lib/places";
import { ALL_PLACES } from "@/lib/static-pages";
import { SITE_TOPICS } from "@/lib/topics";

/**
 * /ulice's page (app/ulice/page.tsx), from its list: the band, then the
 * town's streets by first letter (Polish order), then the villages, each a
 * link, with their streets under it if they have any.
 */
export function AllPlaces({ list }: { list: PlaceList }) {
  const town = list.townId ? localityAnchor(list.townId) : undefined;
  // Every place alike: one without a waste schedule still has its page,
  // its water and IMGW's warnings.
  const Place = ({ place }: { place: ListedPlace }) => (
    <Link href={placePath(place.id)} className="govuk-link">
      {place.label}
    </Link>
  );

  return (
    <div className="govuk-width-container">
      <div className="govuk-grid-row">
        <div className="govuk-grid-column-two-thirds">
          <PageHead
            title={ALL_PLACES.text}
            lead={`Wybierz swoją ulicę albo wieś, żeby sprawdzić ${SITE_TOPICS}.`}
            search="find"
          />

          {/* Ids from SIMC (localityAnchor) on the town's heading and every
              village's line, where the breadcrumbs link; the section keeps
              the old #ulice-heading, at the same spot. */}
          <section id="ulice-heading" aria-labelledby={town}>
            <h2 id={town} className="govuk-heading-m">
              Ulice w Lubaczowie
            </h2>
            {list.town.map(({ letter, places }) => (
              <div key={letter}>
                <h3 className="govuk-heading-s">{letter}</h3>
                <ul className="govuk-list">
                  {places.map((place) => (
                    <li key={place.id}>
                      <Place place={place} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>

          <section aria-labelledby="wsie-heading">
            <h2
              id="wsie-heading"
              className="govuk-heading-m govuk-!-margin-top-6"
            >
              Wsie w gminie Lubaczów
            </h2>
            <ul className="govuk-list">
              {list.villages.map((village) => (
                <li key={village.id} id={localityAnchor(village.id)}>
                  <Place place={village} />
                  {village.streets.length > 0 && (
                    <ul className="govuk-list govuk-!-margin-left-4 govuk-!-margin-top-1">
                      {village.streets.map((street) => (
                        <li key={street.id}>
                          <Place place={street} />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
