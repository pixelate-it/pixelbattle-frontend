/// <reference types="vite/client" />

/** Installed version of each runtime dependency, injected by vite.config.ts. */
declare const __DEPENDENCY_VERSIONS__: Readonly<Record<string, string>>;

/** Location of the source corresponding to this client build. */
declare const __FRONTEND_SOURCE__: string;
