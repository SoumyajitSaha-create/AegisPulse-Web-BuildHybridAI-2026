import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import type { IncidentRecord } from '../types/aegis';
import { normalizeIncidentDoc } from '../utils/triageParser';

export interface SaveIncidentPayload {
  title: string;
  category: string;
  summary: string;
  severity: string;
  inferenceSource: string;
  latencyMs: number;
}

/**
 * Subscribe in real time to /users/{userId}/incidents inside the shared Android/Web Firestore database.
 * Uses includeMetadataChanges so hasPendingWrites accurately drives Synced vs Pending Offline Sync badges,
 * and sorts client-side by normalized createdAtMs descending so records written by Android using either
 * `timestamp` or `createdAt` never get excluded by a single-field Firestore orderBy index filter.
 */
export function subscribeToUserIncidents(
  userId: string,
  onUpdate: (incidents: IncidentRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const incidentsRef = collection(db, 'users', userId, 'incidents');

  return onSnapshot(
    incidentsRef,
    { includeMetadataChanges: true },
    (snapshot) => {
      const normalized = snapshot.docs
        .map((docSnap) =>
          normalizeIncidentDoc(
            docSnap.id,
            docSnap.data() as Record<string, unknown>,
            docSnap.metadata.hasPendingWrites
          )
        )
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(normalized);
    },
    (err) => {
      onError(err);
    }
  );
}

/**
 * Write an incident record to /users/{userId}/incidents/{incidentId} with fields
 * fully compatible with both AegisPulse Android and AegisPulse Web clients.
 */
export async function saveWebIncident(
  userId: string,
  payload: SaveIncidentPayload
): Promise<string> {
  const incidentsRef = collection(db, 'users', userId, 'incidents');
  const nowMs = Date.now();
  const docRef = await addDoc(incidentsRef, {
    title: payload.title,
    category: payload.category,
    summary: payload.summary,
    severity: payload.severity.toUpperCase(),
    inferenceSource: payload.inferenceSource,
    latencyMs: Math.round(payload.latencyMs),
    platform: 'WEB',
    createdAt: serverTimestamp(),
    timestamp: nowMs,
  });
  return docRef.id;
}

/**
 * Delete a synced incident record from /users/{userId}/incidents/{incidentId}.
 */
export async function deleteUserIncident(
  userId: string,
  incidentId: string
): Promise<void> {
  const docRef = doc(db, 'users', userId, 'incidents', incidentId);
  await deleteDoc(docRef);
}
