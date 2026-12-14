import { initOffline } from './offline.ts';
// ToneMatch entry point: wires up the page in the same order the original single script did.

import { initAudio } from './audio.ts';
import { initDemo } from './demo.ts';
import { initFx100 } from './devices/amplifi/fx100.ts';
import { initKemper } from './devices/kemper.ts';
import { initResult } from './ui/result.ts';
import { initNative } from './ui/native.ts';
import { initShell } from './ui/shell.ts';

initOffline();
initResult();
initKemper();
initAudio();
initFx100();
initShell();
initDemo();
initNative();
