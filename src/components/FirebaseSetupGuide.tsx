import { useState } from 'react';
import { Copy, Check, KeyRound, ChevronDown, ChevronUp } from 'lucide-react';

const FIRESTORE_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() {
      return request.auth != null;
    }
    function isAdmin() {
      return isSignedIn() && request.auth.token.email == 'admin@example.com';
    }

    match /posts/{postId} {
      allow read: if true;
      allow create: if isSignedIn()
        && request.resource.data.userId == request.auth.uid;
      allow update: if isSignedIn();
      allow delete: if isSignedIn()
        && (resource.data.userId == request.auth.uid || isAdmin());

      match /likes/{userId} {
        allow read: if true;
        allow write: if isSignedIn() && request.auth.uid == userId;
      }

      match /comments/{commentId} {
        allow read: if true;
        allow create: if isSignedIn()
          && request.resource.data.userId == request.auth.uid;
        allow delete: if isSignedIn()
          && (resource.data.userId == request.auth.uid || isAdmin());
      }
    }
  }
}`;

const STORAGE_RULES_SNIPPET = `rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /posts/{userId}/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null && request.auth.uid == userId;
      allow delete: if request.auth != null;
    }
  }
}`;

export function FirebaseSetupGuide() {
  const [showRules, setShowRules] = useState(false);
  const [copiedField, setCopiedField] = useState<'firestore' | 'storage' | null>(null);

  const handleCopy = async (text: string, field: 'firestore' | 'storage') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Clipboard API fallback ignored if blocked
    }
  };

  return (
    <section className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6">
      <div className="flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
          <KeyRound className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100">
            Connect Your Firebase Project
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
            Paste your project credentials into the{' '}
            <code className="font-mono text-xs px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">
              firebaseConfig
            </code>{' '}
            object at the top of{' '}
            <code className="font-mono text-xs px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">
              src/firebase.ts
            </code>{' '}
            and set{' '}
            <code className="font-mono text-xs px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">
              ADMIN_EMAIL
            </code>{' '}
            for moderation.
          </p>

          <ol className="mt-4 space-y-2 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 list-decimal list-inside">
            <li>Enable <strong className="font-medium text-zinc-900 dark:text-zinc-200">Google</strong> and <strong className="font-medium text-zinc-900 dark:text-zinc-200">Email/Password</strong> in Firebase Authentication.</li>
            <li>Create a <strong className="font-medium text-zinc-900 dark:text-zinc-200">Cloud Firestore</strong> database and <strong className="font-medium text-zinc-900 dark:text-zinc-200">Firebase Storage</strong> bucket.</li>
            <li>Apply the security rules below in your Firebase Console.</li>
          </ol>

          <button
            type="button"
            onClick={() => setShowRules((prev) => !prev)}
            className="mt-4 min-h-[40px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-2 transition-colors"
          >
            <span>{showRules ? 'Hide Security Rules' : 'View Recommended Firestore & Storage Rules'}</span>
            {showRules ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showRules && (
            <div className="mt-4 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Firestore Rules
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(FIRESTORE_RULES_SNIPPET, 'firestore')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 px-2 py-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    {copiedField === 'firestore' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3.5 rounded-2xl bg-zinc-950 text-zinc-200 font-mono text-[11px] leading-relaxed overflow-x-auto border border-zinc-800">
                  {FIRESTORE_RULES_SNIPPET}
                </pre>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Storage Rules
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(STORAGE_RULES_SNIPPET, 'storage')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 px-2 py-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    {copiedField === 'storage' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3.5 rounded-2xl bg-zinc-950 text-zinc-200 font-mono text-[11px] leading-relaxed overflow-x-auto border border-zinc-800">
                  {STORAGE_RULES_SNIPPET}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
