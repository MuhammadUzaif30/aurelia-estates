/**
 * The only param `generateStaticParams` returns for listing and agent pages. Next's
 * cacheComponents needs at least one param at build time, and the build must not read
 * the database, so this value stands in and always renders the 404.
 */
export const BUILD_PLACEHOLDER_SLUG = "__build-placeholder__";
