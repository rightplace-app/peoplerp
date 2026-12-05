import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { rightplaceAppletPreset } from "@rightplace/applet-build/vite-preset";

const preset = rightplaceAppletPreset({
  entry: "src/index.ts",
});

const sharedDir = fileURLToPath(new URL("./shared", import.meta.url));
// Host adapters shared with the In-house repository (repo-split design 4.3).
const hostCompatDir = fileURLToPath(new URL("./node_modules/@rightplace/applet-host-compat/src", import.meta.url));
const peopleSrc = fileURLToPath(new URL("./src", import.meta.url));
const peopleCompat = `${peopleSrc}/compat`;

// Reuse the Email app's gravatar-cached avatar so avatars fetch/cache uniformly
// (same host `cmd_fetch_gravatar` + on-disk cache). CachedAvatar internally
// imports `@/lib/emailUtils`, so that alias is required too.
const hostAlias: Record<string, string> = {
  "@/components/CachedAvatar": `${sharedDir}/email/CachedAvatar`,
  "@/lib/emailUtils": `${sharedDir}/email/emailUtils`,
  "@/stores/appSettingsModalAtoms": `${peopleCompat}/appSettingsModalAtoms`,
  "@/components/resource/ResourceAgentSection": `${peopleCompat}/ResourceAgentSection`,
};

export default defineConfig({
  ...preset,
  resolve: {
    ...preset.resolve,
    alias: {
      ...((preset.resolve?.alias as Record<string, string> | undefined) ?? {}),
      "@rightplace/applet-host-compat": hostCompatDir,
      "@shared": sharedDir,
      ...hostAlias,
    },
  },
  build: {
    ...preset.build,
    outDir: "dist",
    emptyOutDir: true,
  },
});
