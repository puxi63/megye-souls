// W-40a: the Shire campaign's save helpers that need no three.js (the node QA imports them).
import { SAVE_NS } from '../../core/save.js';

/**
 * The one-time carry-over of the user's prototype record (SAVE_NS.shireProto slot 1) into an EMPTY campaign slot: the
 * text is copied as it is (the store's own decode migrates / normalises it on load); the prototype's keys are only
 * read. Returns true when it copied.
 */
export function carryProtoRecord(store, storage) {
  try {
    if (!storage || store.ns !== SAVE_NS.shire) return false;
    if (storage.getItem(store.key(1)) !== null || storage.getItem(store.bakKey(1)) !== null) return false;
    const proto = storage.getItem(`${SAVE_NS.shireProto}-1`);
    if (proto === null) return false;
    const rec = JSON.parse(proto);
    if (rec.campaign !== 'shire') return false;
    rec.world = rec.world || {};
    rec.world.flags = { ...(rec.world.flags || {}), fromProto: true };
    // the prototype's places do not exist on the real map: an xp pile lying there is banked (nothing is lost), the
    // prototype lantern stops being the last fire
    const d = rec.world.drop;
    if (d && typeof d === 'object' && Number.isFinite(d.xp)) rec.xp = (rec.xp || 0) + Math.max(0, d.xp);
    rec.world.drop = null;
    if (rec.world.lastFire === 'wp-mill') rec.world.lastFire = null;
    storage.setItem(store.key(1), JSON.stringify(rec));
    return true;
  } catch {
    return false;
  }
}
