import { collection, onSnapshot, query } from 'firebase/firestore';
import { db } from '../firebase';

export interface SharedParticipantDoc {
  id: string;
  [key: string]: any;
}

type Subscriber = (docs: SharedParticipantDoc[]) => void;

let listeners = new Set<Subscriber>();
let cachedDocs: SharedParticipantDoc[] | null = null;
let activeUnsub: (() => void) | null = null;

function ensureSubscribed() {
  if (activeUnsub) return;
  const q = query(collection(db, 'participants'));
  activeUnsub = onSnapshot(
    q,
    (snapshot) => {
      const list: SharedParticipantDoc[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() });
      });
      cachedDocs = list;
      listeners.forEach((cb) => cb(list));
    },
    (err) => {
      console.error('Shared participants listener error:', err);
    }
  );
}

/**
 * Shares a single Firestore onSnapshot listener for `participants` across all
 * mounted views so navigating tabs never opens redundant 1,459-doc streams.
 */
export function subscribeParticipants(callback: Subscriber): () => void {
  listeners.add(callback);
  ensureSubscribed();
  if (cachedDocs !== null) {
    callback(cachedDocs);
  }
  return () => {
    listeners.delete(callback);
    if (listeners.size === 0 && activeUnsub) {
      activeUnsub();
      activeUnsub = null;
      cachedDocs = null;
    }
  };
}
