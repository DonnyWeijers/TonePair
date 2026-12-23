// Names in the app's language that more than one part shows.

import { t } from '../i18n/index.ts';
import type { DeviceId } from '../devices/device.ts';
import { CATS, isCategory } from '../tone/data.ts';
import type { ToneFor } from '../tone/library.ts';
import type { SetSong } from '../tone/setlist.ts';

/** The device a saved tone is for; empty for a tone of an earlier version, which did not store it. */
export const deviceName = (id: DeviceId | ''): string => (id ? t(`saved.dev.${id}`) : '');
export const typeName = (category: string): string => (isCategory(category) ? CATS[category] : '');
/** The name a tone has when the player gives it none. */
export const toneTitle = (x: ToneFor & { name?: string }): string => x.name || (x.scope === 'song' ? x.song : t('lib.every', { artist: x.artist }));
/** A song without a title is "every song" by the artist. */
export const songTitle = (x: SetSong): string => x.song || t('lib.every', { artist: x.artist });
export const countTones = (n: number): string => (n === 1 ? t('lib.one') : t('lib.many', { n }));
export const countSets = (n: number): string => (n === 1 ? t('set.one') : t('set.many', { n }));
export const countSongs = (n: number): string => (n === 1 ? t('set.oneSong') : t('set.songs', { n }));
export const joined = (...parts: string[]): string => parts.filter(Boolean).join(' · ');
