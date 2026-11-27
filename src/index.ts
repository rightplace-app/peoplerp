export const PEOPLE_APPLET_ID = "@rightplace/people" as const;

export { mount } from "./mount.js";
export type { MountReturn } from "./mount.js";

// Retained while supported Core versions may still host the legacy /people route.
export { default as PeoplePage } from "./pages/PeoplePage.js";

// Re-export the bundle-local context provider for older Core route wrappers.
export { AppletCtxProvider } from "@rightplace/applet-host-compat/compat/appletCtx";
