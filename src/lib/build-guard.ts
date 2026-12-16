/**
 * `next build` must never read the database: images are built once with no database and
 * promoted unchanged to every environment, and content renders at request time (cached
 * by the tagged "use cache" reads). Next sets NEXT_PHASE while it builds.
 */
export const BUILD_PHASE = "phase-production-build";

export class BuildTimeDatabaseError extends Error {
  constructor(operation: string) {
    super(
      `Database read during next build (${operation}). The build never touches the database: ` +
        `move this read into a component that awaits connection() inside <Suspense>.`,
    );
    this.name = "BuildTimeDatabaseError";
  }
}

export function assertNotBuilding(operation: string, phase = process.env.NEXT_PHASE): void {
  if (phase === BUILD_PHASE) throw new BuildTimeDatabaseError(operation);
}
