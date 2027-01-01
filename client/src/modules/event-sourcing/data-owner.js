// Data Owner (ADR-0006, #221): the sync session runs checkDataOwner on every new sign-in, before any network work.

import { installedModules, isLocalOnlyScope } from '../../core/registry.ts';
import { alertDialog, confirmDialog } from '../dialog.js';
import { claimDataOwner, clearFirstPullPending, closeStore, flushPendingPersists, getDataOwner, getUnsyncedEvents, isFirstPullPending, KV_STORE, onDataReplaced, openStore, replaceLocalData } from '../idb-store.js';
import { publishDeferredDefaultBoard } from '../storage.js';
import { getUser, isAuthenticated, logoutUser } from '../sync.js';
import { clearLastUsedProjectId } from '../timetracking-settings.js';
import { flushDomainEvents } from './emitter.js';
import { HLC_NODE_KEY } from './hlc.js';
import { waitForStoppedPull } from './realtime.js';
import { getSyncSessionState, POCKETBASE_NETWORK, SESSION_STATE } from './sync-session.js';

const SWITCH_LOCK = 'kanvana:data-owner-switch';
const WIPE_CHANNEL = 'kanvana:data-owner-wipe';
// The HLC node id identifies this browser, not an account.
const KV_KEYS_KEPT_ON_WIPE = [HLC_NODE_KEY];
const WAIT_UNTIL_VISIBLE = 'wait-until-visible';

let _reload = () => window.location.reload();
let _channel = null;
let _reloading = false;

function reloadPage() {
  if (_reloading) return;
  _reloading = true;
  closeStore();
  _reload();
}

function signedInUserId() {
  return isAuthenticated() ? getUser()?.id ?? null : null;
}

// Called before storage loads, so a wipe during the load still reaches this page.
export function listenForDataOwnerWipe() {
  onDataReplaced(reloadPage);
  if (_channel || typeof BroadcastChannel === 'undefined') return;
  _channel = new BroadcastChannel(WIPE_CHANNEL);
  _channel.onmessage = () => reloadPage();
}

function withSwitchLock(work) {
  return navigator.locks ? navigator.locks.request(SWITCH_LOCK, work) : work();
}

function whenVisible() {
  return new Promise((resolve) => {
    const onChange = () => {
      if (document.visibilityState === 'hidden') return;
      document.removeEventListener('visibilitychange', onChange);
      resolve();
    };
    document.addEventListener('visibilitychange', onChange);
  });
}

async function flushLocalWrites() {
  await flushDomainEvents();
  await flushPendingPersists();
}

function changesLabel(count) {
  return `${count} unsynced ${count === 1 ? 'change' : 'changes'}`;
}

// Read from the store, since events already folded into a snapshot are gone; data this version can't read counts as data.
async function hasStoredContent({ persistKey, decodeState, initialState }) {
  const db = await openStore();
  const decoded = decodeState(await db.get(KV_STORE, persistKey));
  return decoded.kind !== 'valid' || JSON.stringify(decoded.value) !== JSON.stringify(initialState());
}

// What a wipe destroys: changes the server lacks, and the names of applications whose data was never meant to reach it.
async function findLocalLoss() {
  const events = await getUnsyncedEvents();
  const modules = [];
  for (const { manifest, projection } of installedModules) {
    if (!projection || !isLocalOnlyScope(projection.scope)) continue;
    const hasEvents = events.some((event) => event.scope === projection.scope);
    if (hasEvents || await hasStoredContent(projection)) modules.push(manifest.name);
  }
  return { modules, unsynced: events.filter((event) => !isLocalOnlyScope(event.scope)).length, storedUnsynced: events.length };
}

function askToDiscard({ unsynced, modules }) {
  const name = getUser()?.email || getUser()?.name || 'this account';
  const moduleData = `${modules.join(' and ')} data`;
  const lost = [unsynced > 0 && changesLabel(unsynced), modules.length > 0 && moduleData].filter(Boolean).join(' and ');
  const unsyncedText = `This browser holds ${changesLabel(unsynced)} from the account that used it last. They have not reached the server.`;
  const moduleText = `This browser holds ${moduleData} from the account that used it last. It exists only on this device, so signing back in can't recover it.`;
  const after = modules.length > 0
    ? `Cancel signs you out and keeps everything, so you can download a backup of the ${moduleData} first.`
    : 'Cancel signs you out and keeps them, so that account can sign in and send them.';
  return confirmDialog({
    title: unsynced > 0 ? 'Discard unsynced changes?' : `Delete ${moduleData}?`,
    message: [
      unsynced > 0 && unsyncedText,
      modules.length > 0 && moduleText,
      `Continuing as ${name} permanently deletes ${unsynced > 0 && modules.length === 0 ? 'them' : lost}.`,
      after
    ].filter(Boolean).join(' '),
    confirmText: `${unsynced > 0 ? 'Discard' : 'Delete'} ${lost} and continue`,
    cancelText: 'Cancel',
    destructive: true,
  });
}

async function settleAccountSwitch(userId) {
  if (signedInUserId() !== userId) return false;
  // Another tab wiped while this one waited, and this page still holds the old data.
  if (await getDataOwner() === userId) {
    reloadPage();
    return false;
  }
  await waitForStoppedPull();
  await flushLocalWrites();
  let result = { replaced: false };
  while (!result.replaced) {
    // Another tab may have queued more than was agreed to, so this is read again each time.
    const loss = await findLocalLoss();
    if (loss.storedUnsynced > 0 || loss.modules.length > 0) {
      // A prompt in a tab the user is not looking at would leave them waiting on nothing.
      if (document.visibilityState === 'hidden') return WAIT_UNTIL_VISIBLE;
      const discard = await askToDiscard(loss);
      if (signedInUserId() !== userId) return false;
      if (!discard) {
        logoutUser();
        return false;
      }
    }
    clearLastUsedProjectId();
    await flushLocalWrites();
    result = await replaceLocalData({ ownerId: userId, maxUnsynced: loss.storedUnsynced, keepKvKeys: KV_KEYS_KEPT_ON_WIPE });
  }
  _channel?.postMessage('wiped');
  reloadPage();
  return false;
}

// A false result keeps the session signed-out; after a wipe the page is reloading.
export async function checkDataOwner(userId) {
  try {
    if (await claimDataOwner(userId) === userId) return true;
    for (;;) {
      const outcome = await withSwitchLock(() => settleAccountSwitch(userId));
      if (outcome !== WAIT_UNTIL_VISIBLE) return outcome;
      await whenVisible();
    }
  } catch (err) {
    // Reloading closed the connection under this check; failing here would sign the new account out of every tab.
    if (_reloading) return false;
    console.error('[Kanvana] Could not switch account', err);
    if (signedInUserId() === userId) logoutUser();
    await alertDialog({
      title: 'Could not switch account',
      message: 'This browser could not prepare its local data for that account, so you have been signed out. Nothing was changed. Try signing in again.',
    });
    return false;
  }
}

async function settleFirstPull() {
  if (!await isFirstPullPending()) return;
  await publishDeferredDefaultBoard();
  await flushLocalWrites();
  await clearFirstPullPending();
}

// Leader only (#222), since a follower goes live on a pull that did nothing; only a finished pull shows what the account holds.
export function createNetworkSettlingFirstPull() {
  return {
    ...POCKETBASE_NETWORK,
    catchUp: async () => {
      await POCKETBASE_NETWORK.catchUp();
      if (getSyncSessionState() === SESSION_STATE.CATCHING_UP) await settleFirstPull();
    },
  };
}

export function _setReloadForTesting(reload) {
  _reload = reload;
}

export function _resetDataOwnerForTesting() {
  _channel?.close();
  _channel = null;
  _reloading = false;
  _reload = () => window.location.reload();
}
