import { machineVersion } from '../engine/save.ts';
import { M1_PARAMS } from '../machines/m1-final.ts';
import { makeM1 } from '../machines/m1.ts';
import { M2_A, M2_B, M2_TRIAL_SHOW } from '../machines/m2-draft.ts';
import { M2, M2_SHOW } from '../machines/m2-final.ts';
import { makeM2, makeM2Form } from '../machines/m2.ts';
import { M3_SHOW } from '../machines/m3-show.ts';
import { M3 } from '../machines/m3-final.ts';
import { makeM3Form } from '../machines/m3.ts';

/**
 * The version every machine's saves carry (src/engine/save.ts). The build publishes them as
 * versions.json, so that a page can tell whether a newer version would end the session being played.
 * tools/offline-check.ts compares them with what main.ts saves.
 */
export const machineVersions = (): Record<string, string> => ({
  m1: machineVersion('m1', makeM1(M1_PARAMS)),
  m2: machineVersion('m2', makeM2Form(M2), M2_SHOW),
  m3: machineVersion('m3', makeM3Form(M3), M3_SHOW),
  '2a': machineVersion('2a', makeM2(M2_A), M2_TRIAL_SHOW),
  '2b': machineVersion('2b', makeM2(M2_B), M2_TRIAL_SHOW),
});
