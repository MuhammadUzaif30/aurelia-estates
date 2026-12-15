/** Seeded CC0 sample panoramas live in public/tours/; uploaded tours are served from the media bucket. */
export const SAMPLE_TOUR_PREFIX = "/tours/";

/** True only for the bundled sample panoramas, which are labelled as samples on the site. */
export function isSampleTour(url: string): boolean {
  return url.startsWith(SAMPLE_TOUR_PREFIX);
}
