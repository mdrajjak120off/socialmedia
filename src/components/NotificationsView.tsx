import { type User } from 'firebase/auth';
import { doc, writeBatch } from 'firebase/firestore';
import { Bell, CheckCheck } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { formatRelativeTime } from '../utils/formatters';
import { Avatar } from './Avatar';
import type { NotificationItem } from '../types';

interface NotificationsViewProps {
  currentUser: User | null;
  notifications: NotificationItem[];
  onOpenAuth: () => void;
  onSelectNotification: (notif: NotificationItem) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function NotificationsView({
  currentUser,
  notifications,
  onOpenAuth,
  onSelectNotification,
  onToast,
}: NotificationsViewProps) {
  if (!currentUser) {
    return (
      <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-8 text-center">
        <Bell className="w-8 h-8 mx-auto text-zinc-400 mb-3" />
        <h2 className="font-display text-lg font-bold">Notifications</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          Sign in to see reactions, comments, friend requests, and message alerts.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-4 min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
        >
          Sign In
        </button>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleMarkAllRead = async () => {
    if (!db || unreadCount === 0) return;
    try {
      const batch = writeBatch(db);
      notifications
        .filter((n) => !n.read)
        .forEach((n) => {
          batch.update(doc(db!, 'notifications', n.id), { read: true });
        });
      await batch.commit();
      onToast('success', 'All notifications marked as read.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'notifications');
      onToast('error', 'Could not update notifications.');
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <h1 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100">
          Notifications
        </h1>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="min-h-[38px] px-3 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 inline-flex items-center gap-1.5"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-8 text-center text-sm text-zinc-500">
          You&apos;re all caught up. No notifications yet.
        </div>
      ) : (
        <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800 overflow-hidden">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => onSelectNotification(n)}
              className={`w-full p-4 flex items-start gap-3 text-left transition-colors ${
                !n.read
                  ? 'bg-blue-50/60 dark:bg-blue-950/20 hover:bg-blue-50 dark:hover:bg-blue-950/30'
                  : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
              }`}
            >
              <Avatar src={n.fromUserPhoto} name={n.fromUserName} size="md" />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-snug">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {n.fromUserName}
                  </span>{' '}
                  {n.message}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  {formatRelativeTime(n.timestamp)}
                </p>
              </div>
              {!n.read && (
                <span
                  aria-label="Unread"
                  className="w-2.5 h-2.5 rounded-full bg-blue-600 mt-2 shrink-0"
                />
              )}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
