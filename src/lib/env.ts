// What the browser can do. iPadOS reports itself as a Mac, so touch points tell an iPad apart.

const iPadAsMac = (): boolean => navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;

/** iPhone, iPad or iPod: every browser there uses WebKit, so there is no Web MIDI and no Web Serial. */
export const IOS: boolean = /iPad|iPhone|iPod/.test(navigator.userAgent) || iPadAsMac();
export const IPAD: boolean = /iPad/.test(navigator.userAgent) || iPadAsMac();
export const FIREFOX: boolean = /Firefox\//.test(navigator.userAgent);
/** Inside the ToneMatch iOS app (`ios/`): it adds Web Serial (FX100) and Web MIDI (Kemper) to the page. */
export const APP: boolean = !!window.ToneMatchApp;
