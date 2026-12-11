import type { Timestamp } from 'firebase/firestore';
import type { ReactionType } from '../types';

export function formatRelativeTime(timestamp: Timestamp | Date | null | undefined): string {
  if (!timestamp) return 'Just now';

  const date =
    timestamp instanceof Date
      ? timestamp
      : typeof (timestamp as Timestamp).toDate === 'function'
      ? (timestamp as Timestamp).toDate()
      : new Date();

  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 45) return 'Just now';
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  if (diffSeconds < 604800) return `${Math.floor(diffSeconds / 86400)}d ago`;

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function formatJoinDate(timestamp: Timestamp | Date | null | undefined): string {
  if (!timestamp) return 'Recently joined';
  const date =
    timestamp instanceof Date
      ? timestamp
      : typeof (timestamp as Timestamp).toDate === 'function'
      ? (timestamp as Timestamp).toDate()
      : new Date();

  return date.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

export function formatVideoDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function getInitials(name: string | null | undefined): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const REACTIONS: {
  type: ReactionType;
  emoji: string;
  label: string;
  colorClass: string;
}[] = [
  { type: 'like', emoji: '👍', label: 'Like', colorClass: 'text-blue-600 dark:text-blue-400' },
  { type: 'love', emoji: '❤️', label: 'Love', colorClass: 'text-rose-600 dark:text-rose-400' },
  { type: 'haha', emoji: '😂', label: 'Haha', colorClass: 'text-amber-500 dark:text-amber-400' },
  { type: 'wow', emoji: '😮', label: 'Wow', colorClass: 'text-amber-500 dark:text-amber-400' },
  { type: 'sad', emoji: '😢', label: 'Sad', colorClass: 'text-sky-600 dark:text-sky-400' },
  { type: 'angry', emoji: '😡', label: 'Angry', colorClass: 'text-orange-600 dark:text-orange-400' },
];

export const EMPTY_REACTION_COUNTS: Record<ReactionType, number> = {
  like: 0,
  love: 0,
  haha: 0,
  wow: 0,
  sad: 0,
  angry: 0,
};

export const POST_BACKGROUNDS = [
  { id: 'none', label: 'Default', className: '' },
  { id: 'cobalt', label: 'Cobalt', className: 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white' },
  { id: 'crimson', label: 'Crimson', className: 'bg-gradient-to-br from-rose-600 to-pink-700 text-white' },
  { id: 'emerald', label: 'Forest', className: 'bg-gradient-to-br from-emerald-600 to-teal-700 text-white' },
  { id: 'amber', label: 'Sunset', className: 'bg-gradient-to-br from-amber-500 to-orange-600 text-white' },
  { id: 'charcoal', label: 'Midnight', className: 'bg-gradient-to-br from-zinc-800 to-zinc-950 text-white' },
];

export const FEELINGS_LIST = [
  'Feeling Happy',
  'Feeling Excited',
  'Feeling Grateful',
  'Feeling Relaxed',
  'Watching a Movie',
  'Listening to Music',
  'Gaming',
  'Traveling',
  'Celebrating',
];

export function getAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: string }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/requires-recent-login':
      return 'Please sign out and sign in again before changing your password.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups for this site.';
    case 'auth/network-request-failed':
      return 'Network error occurred. Please check your internet connection.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in your Firebase Authentication console.';
    default:
      if (error instanceof Error && error.message) {
        return error.message;
      }
      return 'Authentication failed. Please try again.';
  }
}
