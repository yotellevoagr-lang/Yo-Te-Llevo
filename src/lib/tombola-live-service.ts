import { doc, onSnapshot, setDoc, getDoc } from "firebase/firestore";
import { db } from "./firebase";
import {
  sanitizeLiveBroadcastState,
  TOMBOLA_LIVE_DOC_ID,
  type LiveBroadcastState,
} from "./tombola-live-utils";
import { schedulePublicCatalogPublish } from "./public-catalog-sync";

const LIVE_DOC_REF = () => doc(db, "settings", TOMBOLA_LIVE_DOC_ID);

/**
 * Publishes or updates the authoritative live tombola broadcast state in Firestore
 * (settings/tombola_live — admin-write, public-read).
 */
export async function publishLiveBroadcastState(
  state: LiveBroadcastState
): Promise<LiveBroadcastState> {
  const sanitized = sanitizeLiveBroadcastState(state);
  await setDoc(LIVE_DOC_REF(), sanitized, { merge: true });
  schedulePublicCatalogPublish("settings:tombola_live");
  return sanitized;
}

/**
 * Reads the current live broadcast state once (used for initial check / banner).
 */
export async function getLiveBroadcastState(): Promise<LiveBroadcastState | null> {
  try {
    const snap = await getDoc(LIVE_DOC_REF());
    if (!snap.exists()) return null;
    return snap.data() as LiveBroadcastState;
  } catch (err) {
    console.warn("[TombolaLive] Could not read live state:", err);
    return null;
  }
}

/**
 * Subscribes in real time to the live tombola broadcast state.
 * Always returns the Firestore unsubscribe callback for clean unmount.
 */
export function subscribeLiveBroadcastState(
  onUpdate: (state: LiveBroadcastState | null) => void,
  onError?: (error: unknown) => void
): () => void {
  return onSnapshot(
    LIVE_DOC_REF(),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(snap.data() as LiveBroadcastState);
    },
    (error) => {
      console.warn("[TombolaLive] Snapshot listener error:", error);
      onError?.(error);
    }
  );
}
