// ============================================================================
// FIREBASE CONFIGURATION — PASTE YOUR FIREBASE PROJECT CREDENTIALS BELOW
// Find these in Firebase Console -> Project Settings -> Your Apps -> Web App
// ============================================================================
export const firebaseConfig = {
  apiKey: "AIzaSyCYuB90r1EoSOzuAchBFxZPo1aPp-SLgUg",
  authDomain: "project-7a90bb6b-e301-4df3-887.firebaseapp.com",
  projectId: "project-7a90bb6b-e301-4df3-887",
  storageBucket: "project-7a90bb6b-e301-4df3-887.firebasestorage.app",
  messagingSenderId: "70182248285",
  appId: "1:70182248285:web:e2f5bb1ae9454e339852b4"
};

// Admin email for moderation controls (can delete any post or comment)
export const ADMIN_EMAIL = "rahimspvlogs@gmail.com";
// ============================================================================

import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';

// Detect whether the user has replaced the placeholder Firebase credentials
export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  !firebaseConfig.apiKey.startsWith('YOUR_') &&
  firebaseConfig.projectId &&
  !firebaseConfig.projectId.startsWith('YOUR_')
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let storage: FirebaseStorage | null = null;
let googleProvider: GoogleAuthProvider | null = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  try {
    // Force HTTP long-polling so Firestore connects reliably inside sandboxed iframes/proxies
    db = initializeFirestore(app, {
      experimentalForceLongPolling: true,
    });
  } catch {
    db = getFirestore(app);
  }
  storage = getStorage(app);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });
}

export { app, auth, db, storage, googleProvider };

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isOfflineFirestoreError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: string }).code).toLowerCase()
      : '';
  return (
    msg.includes('client is offline') ||
    msg.includes('offline') ||
    code === 'unavailable' ||
    msg.includes('unavailable')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): Error {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId ?? null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  if (!isOfflineFirestoreError(error)) {
    console.error('Firestore Error:', JSON.stringify(errInfo));
  }
  return new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<'online' | 'offline'> {
  if (!db) return 'offline';
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return 'online';
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      return 'offline';
    }
    // Permission denied or missing test doc still means Firestore server responded!
    return 'online';
  }
}
