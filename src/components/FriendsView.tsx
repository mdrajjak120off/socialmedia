import { useState } from 'react';
import { type User } from 'firebase/auth';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  UserPlus,
  UserCheck,
  UserMinus,
  Ban,
  MessageCircle,
  Check,
  X,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Avatar } from './Avatar';
import type { UserProfile } from '../types';

interface FriendsViewProps {
  currentUser: User | null;
  currentUserProfile: UserProfile | null;
  allUsers: UserProfile[];
  onOpenAuth: () => void;
  onViewProfile: (userId: string) => void;
  onOpenChat: (friend: UserProfile) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function FriendsView({
  currentUser,
  currentUserProfile,
  allUsers,
  onOpenAuth,
  onViewProfile,
  onOpenChat,
  onToast,
}: FriendsViewProps) {
  const [subTab, setSubTab] = useState<'discover' | 'requests' | 'all'>('discover');
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!currentUser || !currentUserProfile) {
    return (
      <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-8 text-center">
        <Users className="w-8 h-8 mx-auto text-zinc-400 mb-3" />
        <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100">
          Connect with Friends
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-sm mx-auto">
          Sign in to find people you may know, manage friend requests, and message friends in real time.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-4 min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
        >
          Sign In
        </button>
      </div>
    );
  }

  const myUid = currentUser.uid;
  const blockedSet = new Set(currentUserProfile.blockedUsers ?? []);
  const friendsSet = new Set(currentUserProfile.friends ?? []);
  const sentSet = new Set(currentUserProfile.friendRequestsSent ?? []);
  const receivedSet = new Set(currentUserProfile.friendRequestsReceived ?? []);

  const visibleUsers = allUsers.filter(
    (u) =>
      u.uid !== myUid &&
      !u.banned &&
      !blockedSet.has(u.uid) &&
      !(u.blockedUsers ?? []).includes(myUid)
  );

  const incomingRequests = visibleUsers.filter((u) => receivedSet.has(u.uid));
  const sentRequests = visibleUsers.filter((u) => sentSet.has(u.uid));
  const friendsList = visibleUsers.filter((u) => friendsSet.has(u.uid));

  const peopleYouMayKnow = visibleUsers.filter((u) => {
    if (friendsSet.has(u.uid) || receivedSet.has(u.uid) || sentSet.has(u.uid)) {
      return false;
    }
    if (u.privacy?.whoCanSendRequests === 'friends_of_friends') {
      const sharesFriend = (u.friends ?? []).some((fid) => friendsSet.has(fid));
      return sharesFriend;
    }
    return true;
  });

  const handleSendRequest = async (target: UserProfile) => {
    if (!db || busyId) return;
    setBusyId(target.uid);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', myUid), {
        friendRequestsSent: arrayUnion(target.uid),
      });
      batch.update(doc(db, 'users', target.uid), {
        friendRequestsReceived: arrayUnion(myUid),
      });
      await batch.commit();

      await addDoc(collection(db, 'notifications'), {
        toUserId: target.uid,
        fromUserId: myUid,
        fromUserName: currentUserProfile.displayName,
        fromUserPhoto: currentUserProfile.photoURL,
        type: 'friend_request',
        message: 'sent you a friend request',
        read: false,
        timestamp: serverTimestamp(),
      }).catch(() => {});

      onToast('success', `Friend request sent to ${target.displayName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
      onToast('error', 'Could not send friend request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelRequest = async (target: UserProfile) => {
    if (!db || busyId) return;
    setBusyId(target.uid);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', myUid), {
        friendRequestsSent: arrayRemove(target.uid),
      });
      batch.update(doc(db, 'users', target.uid), {
        friendRequestsReceived: arrayRemove(myUid),
      });
      await batch.commit();
      onToast('info', 'Friend request cancelled.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}`);
      onToast('error', 'Could not cancel request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRequest = async (target: UserProfile) => {
    if (!db || busyId) return;
    setBusyId(target.uid);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', myUid), {
        friendRequestsReceived: arrayRemove(target.uid),
        friends: arrayUnion(target.uid),
      });
      batch.update(doc(db, 'users', target.uid), {
        friendRequestsSent: arrayRemove(myUid),
        friends: arrayUnion(myUid),
      });
      await batch.commit();

      await addDoc(collection(db, 'notifications'), {
        toUserId: target.uid,
        fromUserId: myUid,
        fromUserName: currentUserProfile.displayName,
        fromUserPhoto: currentUserProfile.photoURL,
        type: 'friend_accept',
        message: 'accepted your friend request',
        read: false,
        timestamp: serverTimestamp(),
      }).catch(() => {});

      onToast('success', `You and ${target.displayName} are now friends!`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}`);
      onToast('error', 'Could not confirm friend request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRequest = async (target: UserProfile) => {
    if (!db || busyId) return;
    setBusyId(target.uid);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', myUid), {
        friendRequestsReceived: arrayRemove(target.uid),
      });
      batch.update(doc(db, 'users', target.uid), {
        friendRequestsSent: arrayRemove(myUid),
      });
      await batch.commit();
      onToast('info', 'Request deleted.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}`);
      onToast('error', 'Could not delete request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnfriend = async (target: UserProfile) => {
    if (!db || busyId) return;
    setBusyId(target.uid);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', myUid), {
        friends: arrayRemove(target.uid),
      });
      batch.update(doc(db, 'users', target.uid), {
        friends: arrayRemove(myUid),
      });
      await batch.commit();
      onToast('info', `Unfriended ${target.displayName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}`);
      onToast('error', 'Could not unfriend.');
    } finally {
      setBusyId(null);
    }
  };

  const handleBlockUser = async (target: UserProfile) => {
    if (!db || busyId) return;
    setBusyId(target.uid);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', myUid), {
        blockedUsers: arrayUnion(target.uid),
        friends: arrayRemove(target.uid),
        friendRequestsSent: arrayRemove(target.uid),
        friendRequestsReceived: arrayRemove(target.uid),
      });
      batch.update(doc(db, 'users', target.uid), {
        friends: arrayRemove(myUid),
        friendRequestsSent: arrayRemove(myUid),
        friendRequestsReceived: arrayRemove(myUid),
      });
      await batch.commit();
      onToast('info', `Blocked ${target.displayName}. Manage blocked users in Settings.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}`);
      onToast('error', 'Could not block user.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation tabs */}
      <div
        role="tablist"
        aria-label="Friends sections"
        className="flex items-center gap-1 p-1 rounded-2xl bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'discover'}
          onClick={() => setSubTab('discover')}
          className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
            subTab === 'discover'
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
              : 'text-zinc-600 dark:text-zinc-400'
          }`}
        >
          Suggestions
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'requests'}
          onClick={() => setSubTab('requests')}
          className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
            subTab === 'requests'
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
              : 'text-zinc-600 dark:text-zinc-400'
          }`}
        >
          <span>Requests</span>
          {incomingRequests.length > 0 && (
            <span className="font-mono text-xs text-rose-600 dark:text-rose-400 font-bold">
              ({incomingRequests.length})
            </span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'all'}
          onClick={() => setSubTab('all')}
          className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
            subTab === 'all'
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
              : 'text-zinc-600 dark:text-zinc-400'
          }`}
        >
          All Friends ({friendsList.length})
        </button>
      </div>

      {/* People You May Know */}
      {subTab === 'discover' && (
        <section className="space-y-3">
          <h2 className="font-display text-base font-bold px-1">People You May Know</h2>
          {peopleYouMayKnow.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-8 text-center text-sm text-zinc-500">
              No new friend suggestions right now.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {peopleYouMayKnow.map((person) => (
                <div
                  key={person.uid}
                  className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onViewProfile(person.uid)}
                    className="flex items-center gap-3 min-w-0 text-left"
                  >
                    <Avatar src={person.photoURL} name={person.displayName} size="md" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate hover:underline">
                        {person.displayName}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {person.city || `@${person.username}`}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === person.uid}
                    onClick={() => handleSendRequest(person)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Add Friend</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Friend Requests (Incoming + Sent) */}
      {subTab === 'requests' && (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="font-display text-base font-bold px-1">
              Incoming Requests ({incomingRequests.length})
            </h2>
            {incomingRequests.length === 0 ? (
              <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 text-center text-sm text-zinc-500">
                No pending friend requests.
              </div>
            ) : (
              <div className="space-y-2.5">
                {incomingRequests.map((person) => (
                  <div
                    key={person.uid}
                    className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 flex items-center justify-between gap-3 flex-wrap"
                  >
                    <button
                      type="button"
                      onClick={() => onViewProfile(person.uid)}
                      className="flex items-center gap-3 min-w-0 text-left"
                    >
                      <Avatar src={person.photoURL} name={person.displayName} size="md" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate hover:underline">
                          {person.displayName}
                        </p>
                        <p className="text-xs text-zinc-500 truncate">
                          {person.bio || `@${person.username}`}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === person.uid}
                        onClick={() => handleConfirmRequest(person)}
                        className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Confirm</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === person.uid}
                        onClick={() => handleDeleteRequest(person)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="font-display text-base font-bold px-1">
              Sent Requests ({sentRequests.length})
            </h2>
            {sentRequests.length === 0 ? (
              <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 text-center text-sm text-zinc-500">
                No sent requests awaiting reply.
              </div>
            ) : (
              <div className="space-y-2.5">
                {sentRequests.map((person) => (
                  <div
                    key={person.uid}
                    className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onViewProfile(person.uid)}
                      className="flex items-center gap-3 min-w-0 text-left"
                    >
                      <Avatar src={person.photoURL} name={person.displayName} size="md" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{person.displayName}</p>
                        <p className="text-xs text-zinc-500 truncate">Request pending</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === person.uid}
                      onClick={() => handleCancelRequest(person)}
                      className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                    >
                      Cancel Request
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* All Friends */}
      {subTab === 'all' && (
        <section className="space-y-3">
          <h2 className="font-display text-base font-bold px-1">
            All Friends ({friendsList.length})
          </h2>
          {friendsList.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-8 text-center text-sm text-zinc-500">
              You haven&apos;t added any friends yet. Check Suggestions to connect!
            </div>
          ) : (
            <div className="space-y-2.5">
              {friendsList.map((friend) => (
                <div
                  key={friend.uid}
                  className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 flex items-center justify-between gap-3 flex-wrap"
                >
                  <button
                    type="button"
                    onClick={() => onViewProfile(friend.uid)}
                    className="flex items-center gap-3 min-w-0 text-left"
                  >
                    <div className="relative">
                      <Avatar src={friend.photoURL} name={friend.displayName} size="md" />
                      {friend.isOnline && (
                        <span
                          aria-label="Online"
                          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-zinc-900"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate hover:underline">
                        {friend.displayName}
                      </p>
                      <p className="text-xs text-zinc-500 truncate inline-flex items-center gap-1">
                        <UserCheck className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        <span>{friend.city || 'Friend'}</span>
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenChat(friend)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Message</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === friend.uid}
                      onClick={() => handleUnfriend(friend)}
                      title="Unfriend"
                      aria-label={`Unfriend ${friend.displayName}`}
                      className="min-w-[40px] min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center"
                    >
                      <UserMinus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === friend.uid}
                      onClick={() => handleBlockUser(friend)}
                      title="Block user"
                      aria-label={`Block ${friend.displayName}`}
                      className="min-w-[40px] min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-zinc-500 hover:text-rose-600 flex items-center justify-center"
                    >
                      <Ban className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
