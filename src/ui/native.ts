// The iOS app's native connection screen (#29, App Review guideline 4.2): device choice, connection status, connect
// and the demo in SwiftUI (ios/TonePairWeb/Sources/ConnectionView.swift), next to the page. The page stays in charge:
// it reports what it shows to the app, and the app's actions go through the page's own controls, so the device
// code and its safety checks are the same as on the web.

import { APP } from '../lib/env.ts';
import { $ } from '../lib/dom.ts';
import { connectionAction, connectionState, type ConnectionAction } from './connection.ts';

export function initNative(): void {
  const native = window.webkit?.messageHandlers?.tmApp;
  if (!APP || !native) return;
  let last = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const post = () => {
    timer = undefined;
    const state = connectionState();
    const json = JSON.stringify(state);
    if (json === last) return;
    last = json;
    native.postMessage({ op: 'connection', state }).catch(() => {}); // an older app does not know this message
  };
  // the page changes often (the spectrum, every knob move): read its state at most every 150 ms
  const soon = () => { timer ??= setTimeout(post, 150) };
  new MutationObserver(soon).observe(document.body, {
    subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'disabled', 'inert'],
  });
  document.addEventListener('tonepair:top', soon);
  $('rigSel').addEventListener('change', soon); // before a connection nothing else on the page changes with the rig
  window.TonePairNative = Object.freeze({ connection: (a: ConnectionAction) => connectionAction(a) });
  post();
}
