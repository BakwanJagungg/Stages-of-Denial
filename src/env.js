/**
 * True only on a dev server that actually ships the local importer backend (/api/*).
 * Static production builds (GitHub Pages) and the public repo have no backend.
 */
export const HAS_LOCAL_API = !import.meta.env.PROD && __HAS_IMPORTER__;
