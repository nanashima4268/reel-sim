import { MACHINES, versionOf } from '../machines/registry.ts';

/**
 * The version every machine's saves carry (src/engine/save.ts). The build publishes them as
 * versions.json, so that a page can tell whether a newer version would end the session being played.
 * tools/offline-check.ts compares them with what slot.ts saves.
 */
export const machineVersions = (): Record<string, string> =>
  Object.fromEntries(Object.keys(MACHINES).map((k) => [k, versionOf(k)]));
