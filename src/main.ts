// TonePair entry point: wires up the page in the same order the original single script did, after the page's own
// texts are in its language (modules read some of them, such as the status lines they put back).

import { initLang } from './i18n/index.ts';
import { initOffline } from './offline.ts';
import { initAudio } from './audio.ts';
import { initDemo } from './demo.ts';
import { initFx100 } from './ui/devices/fx100.ts';
import { initKemper } from './ui/devices/kemper.ts';
import { initMidi } from './ui/devices/midi.ts';
import { initFirstRun } from './ui/first-run.ts';
import { initHear } from './ui/hear.ts';
import { initLibrary } from './ui/library.ts';
import { initMatch } from './ui/match.ts';
import { initMoved } from './ui/moved.ts';
import { initPlay } from './ui/play.ts';
import { initReport } from './ui/report.ts';
import { initResult } from './ui/result.ts';
import { initNative } from './ui/native.ts';
import { initSave } from './ui/save-sheet.ts';
import { initSetlists } from './ui/setlists.ts';
import { initShare } from './ui/share.ts';
import { initShortcuts } from './ui/shortcuts.ts';
import { initShell } from './ui/shell.ts';

initLang();
initReport();
initOffline();
initResult();
initSave();
initLibrary();
initSetlists();
initPlay();
initKemper();
initAudio();
initMatch();
initHear();
initFx100();
initMidi();
initShell();
initFirstRun();
initDemo();
initNative();
initShortcuts();
initShare();
initMoved();
