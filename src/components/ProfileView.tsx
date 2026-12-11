import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { updateProfile, type User } from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  doc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Camera,
  Briefcase,
  GraduationCap,
  MapPin,
  Heart,
  Calendar,
  Edit3,
  MessageCircle,
  UserPlus,
  UserCheck,
  UserMinus,
  Ban,
  ShieldCheck,
  LogOut,
  Loader2,
  Lock,
  Film,
  X,
} from 'lucide-react';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../firebase';
import { uploadMediaFile } from '../utils/mediaUpload';
import { formatJoinDate } from '../utils/formatters';
import { Avatar } from './Avatar';
import { AuthPanel } from './AuthModal';
import { PostCard } from './PostCard';
import type { Post, UserProfile } from '../types';

interface ProfileViewProps {
  profileUser: UserProfile | null;
  currentUser: User | null;
  currentUserProfile: UserProfile | null;
  allUsers: UserProfile[];
  posts: Post[];
  onSignOut: () => void;
  onOpenAuth: () => void;
  onViewProfile: (userId: string) => void;
  onOpenChat: (user: UserProfile) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

type ProfileSubTab = 'posts' | 'about' | 'friends' | 'media';

export function ProfileView({
  profileUser,
  currentUser,
  currentUserProfile,
  allUsers,
  posts,
  onSignOut,
  onOpenAuth,
  onViewProfile,
  onOpenChat,
  onToast,
}: ProfileViewProps) {
  const [subTab, setSubTab] = useState<ProfileSubTab>('posts');
  const [editingAbout, setEditingAbout] = useState(false);
  const [savingAbout, setSavingAbout] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState<'avatar' | 'cover' | null>(null);

  const [bio, setBio] = useState(profileUser?.bio ?? '');
  const [work, setWork] = useState(profileUser?.work ?? '');
  const [education, setEducation] = useState(profileUser?.education ?? '');
  const [city, setCity] = useState(profileUser?.city ?? '');
  const [relationshipStatus, setRelationshipStatus] = useState(
    profileUser?.relationshipStatus ?? ''
  );

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  if (!profileUser) {
    return (
      <div className="space-y-4">
        <AuthPanel onToast={onToast} />
      </div>
    );
  }

  const isOwnProfile = Boolean(currentUser && currentUser.uid === profileUser.uid);
  const isProfileAdmin = Boolean(
    profileUser.email &&
      profileUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  const myFriends = new Set(currentUserProfile?.friends ?? []);
  const mySent = new Set(currentUserProfile?.friendRequestsSent ?? []);
  const myReceived = new Set(currentUserProfile?.friendRequestsReceived ?? []);
  const isFriend = myFriends.has(profileUser.uid);
  const isSent = mySent.has(profileUser.uid);
  const isReceived = myReceived.has(profileUser.uid);

  // Filter posts visible on this user's timeline
  const timelinePosts = posts.filter((p) => {
    if (p.userId !== profileUser.uid) return false;
    if (isOwnProfile) return true;
    if (p.privacy === 'public') return true;
    if (p.privacy === 'friends' && isFriend) return true;
    return false;
  });

  const mediaPosts = timelinePosts.filter(
    (p) => p.mediaType === 'image' || p.mediaType === 'video'
  );

  // Respect friendsListVisibility setting
  const friendsVisibility = profileUser.privacy?.friendsListVisibility ?? 'public';
  const canViewFriendsList =
    isOwnProfile ||
    friendsVisibility === 'public' ||
    (friendsVisibility === 'friends' && isFriend);

  const profileFriendsList = allUsers.filter((u) =>
    (profileUser.friends ?? []).includes(u.uid)
  );

  const handleOpenEditAbout = () => {
    setBio(profileUser.bio || '');
    setWork(profileUser.work || '');
    setEducation(profileUser.education || '');
    setCity(profileUser.city || '');
    setRelationshipStatus(profileUser.relationshipStatus || '');
    setEditingAbout(true);
  };

  const handleSaveAbout = async (e: FormEvent) => {
    e.preventDefault();
    if (!db || !currentUser || !isOwnProfile) return;
    setSavingAbout(true);
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        bio: bio.trim().slice(0, 220),
        work: work.trim().slice(0, 100),
        education: education.trim().slice(0, 100),
        city: city.trim().slice(0, 80),
        relationshipStatus: relationshipStatus.trim().slice(0, 60),
      });
      setEditingAbout(false);
      onToast('success', 'Profile details updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
      onToast('error', 'Could not save profile details.');
    } finally {
      setSavingAbout(false);
    }
  };

  const handleUploadProfileImage = async (
    e: ChangeEvent<HTMLInputElement>,
    kind: 'avatar' | 'cover'
  ) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser || !db || !isOwnProfile) return;
    if (!file.type.startsWith('image/')) {
      onToast('error', 'Please select an image file.');
      return;
    }

    setUploadingPhoto(kind);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const res = await uploadMediaFile(
        file,
        `profiles/${currentUser.uid}/${kind}_${Date.now()}_${safeName}`
      );

      if (kind === 'avatar') {
        await updateDoc(doc(db, 'users', currentUser.uid), { photoURL: res.url });
        // Firebase Auth photoURL has a length limit when using data URLs; only update Auth if short HTTP URL
        if (res.url.startsWith('http')) {
          await updateProfile(currentUser, { photoURL: res.url }).catch(() => {});
        }
        onToast('success', 'Profile picture updated!');
      } else {
        await updateDoc(doc(db, 'users', currentUser.uid), { coverURL: res.url });
        onToast('success', 'Cover photo updated!');
      }
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Failed to upload image.'
      );
    } finally {
      setUploadingPhoto(null);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleFriendAction = async (
    action: 'add' | 'cancel' | 'confirm' | 'unfriend' | 'block'
  ) => {
    if (!db || !currentUser || isOwnProfile) return;
    const myUid = currentUser.uid;
    const targetUid = profileUser.uid;

    try {
      const batch = writeBatch(db);
      if (action === 'add') {
        batch.update(doc(db, 'users', myUid), {
          friendRequestsSent: arrayUnion(targetUid),
        });
        batch.update(doc(db, 'users', targetUid), {
          friendRequestsReceived: arrayUnion(myUid),
        });
        await batch.commit();
        onToast('success', 'Friend request sent.');
      } else if (action === 'cancel') {
        batch.update(doc(db, 'users', myUid), {
          friendRequestsSent: arrayRemove(targetUid),
        });
        batch.update(doc(db, 'users', targetUid), {
          friendRequestsReceived: arrayRemove(myUid),
        });
        await batch.commit();
        onToast('info', 'Request cancelled.');
      } else if (action === 'confirm') {
        batch.update(doc(db, 'users', myUid), {
          friendRequestsReceived: arrayRemove(targetUid),
          friends: arrayUnion(targetUid),
        });
        batch.update(doc(db, 'users', targetUid), {
          friendRequestsSent: arrayRemove(myUid),
          friends: arrayUnion(myUid),
        });
        await batch.commit();
        onToast('success', `You and ${profileUser.displayName} are now friends!`);
      } else if (action === 'unfriend') {
        batch.update(doc(db, 'users', myUid), { friends: arrayRemove(targetUid) });
        batch.update(doc(db, 'users', targetUid), { friends: arrayRemove(myUid) });
        await batch.commit();
        onToast('info', `Unfriended ${profileUser.displayName}.`);
      } else if (action === 'block') {
        batch.update(doc(db, 'users', myUid), {
          blockedUsers: arrayUnion(targetUid),
          friends: arrayRemove(targetUid),
          friendRequestsSent: arrayRemove(targetUid),
          friendRequestsReceived: arrayRemove(targetUid),
        });
        batch.update(doc(db, 'users', targetUid), {
          friends: arrayRemove(myUid),
          friendRequestsSent: arrayRemove(myUid),
          friendRequestsReceived: arrayRemove(myUid),
        });
        await batch.commit();
        onToast('info', `Blocked ${profileUser.displayName}.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
      onToast('error', 'Could not update friendship status.');
    }
  };

  return (
    <div className="space-y-5">
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => handleUploadProfileImage(e, 'cover')}
        className="hidden"
      />
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => handleUploadProfileImage(e, 'avatar')}
        className="hidden"
      />

      {/* Profile Header Card (Cover + Circular Avatar) */}
      <section className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        {/* Cover Banner */}
        <div className="relative h-44 sm:h-56 w-full bg-gradient-to-br from-blue-600/80 via-indigo-700/80 to-zinc-900">
          {profileUser.coverURL && (
            <img
              src={profileUser.coverURL}
              alt={`${profileUser.displayName}'s cover`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          )}

          {isOwnProfile && (
            <button
              type="button"
              disabled={uploadingPhoto !== null}
              onClick={() => coverInputRef.current?.click()}
              className="absolute bottom-3 right-3 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-black/65 hover:bg-black/85 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-xs transition-colors"
            >
              {uploadingPhoto === 'cover' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              <span>Edit Cover</span>
            </button>
          )}
        </div>

        {/* Profile Info Bar */}
        <div className="px-5 sm:px-6 pb-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12 sm:-mt-14 relative z-10">
            <div className="flex items-end gap-4 min-w-0">
              <div className="relative shrink-0">
                <div className="rounded-full ring-4 ring-white dark:ring-zinc-900 bg-white dark:bg-zinc-900">
                  <Avatar
                    src={profileUser.photoURL}
                    name={profileUser.displayName}
                    size="xl"
                    className="w-24 h-24 sm:w-28 sm:h-28 text-2xl"
                  />
                </div>
                {isOwnProfile && (
                  <button
                    type="button"
                    disabled={uploadingPhoto !== null}
                    onClick={() => avatarInputRef.current?.click()}
                    aria-label="Edit profile picture"
                    className="absolute bottom-0 right-0 w-9 h-9 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-2 border-white dark:border-zinc-900 flex items-center justify-center shadow-md hover:scale-105 transition-transform"
                  >
                    {uploadingPhoto === 'avatar' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Camera className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>

              <div className="min-w-0 pb-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="font-display text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {profileUser.displayName}
                  </h1>
                  {isProfileAdmin && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400">
                      <ShieldCheck className="w-4 h-4" />
                      <span>Admin</span>
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                  @{profileUser.username} ·{' '}
                  <span className="font-mono tabular-nums">
                    {(profileUser.friends ?? []).length}
                  </span>{' '}
                  friends
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 flex-wrap">
              {isOwnProfile ? (
                <>
                  <button
                    type="button"
                    onClick={handleOpenEditAbout}
                    className="min-h-[40px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>Edit Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </>
              ) : currentUser ? (
                <>
                  {isFriend ? (
                    <button
                      type="button"
                      onClick={() => handleFriendAction('unfriend')}
                      className="min-h-[40px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
                    >
                      <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>Friends</span>
                      <UserMinus className="w-3.5 h-3.5 ml-1 text-zinc-400" />
                    </button>
                  ) : isReceived ? (
                    <button
                      type="button"
                      onClick={() => handleFriendAction('confirm')}
                      className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
                    >
                      <UserCheck className="w-4 h-4" />
                      <span>Confirm Request</span>
                    </button>
                  ) : isSent ? (
                    <button
                      type="button"
                      onClick={() => handleFriendAction('cancel')}
                      className="min-h-[40px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs sm:text-sm font-semibold"
                    >
                      Cancel Request
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleFriendAction('add')}
                      className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>Add Friend</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenChat(profileUser)}
                    className="min-h-[40px] px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-900 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Message</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleFriendAction('block')}
                    title="Block user"
                    aria-label="Block user"
                    className="min-w-[40px] min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-zinc-500 hover:text-rose-600 flex items-center justify-center"
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="min-h-[40px] px-4 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-semibold"
                >
                  Sign In to Connect
                </button>
              )}
            </div>
          </div>

          {profileUser.bio && (
            <p className="mt-4 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {profileUser.bio}
            </p>
          )}

          {/* Profile Sub-Tabs */}
          <div className="mt-5 pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center gap-1 overflow-x-auto">
            {(
              [
                { key: 'posts', label: 'Posts' },
                { key: 'about', label: 'About' },
                { key: 'friends', label: 'Friends' },
                { key: 'media', label: 'Photos & Videos' },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setSubTab(t.key)}
                className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                  subTab === t.key
                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Posts Tab */}
      {subTab === 'posts' && (
        <div className="space-y-4">
          {timelinePosts.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-8 text-center text-sm text-zinc-500">
              No posts to display on this timeline.
            </div>
          ) : (
            timelinePosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                currentUser={currentUser}
                currentUserProfile={currentUserProfile}
                onOpenAuth={onOpenAuth}
                onViewProfile={onViewProfile}
                onToast={onToast}
              />
            ))
          )}
        </div>
      )}

      {/* About Tab */}
      {subTab === 'about' && (
        <section className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold">About {profileUser.displayName}</h2>
            {isOwnProfile && (
              <button
                type="button"
                onClick={handleOpenEditAbout}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Edit Details
              </button>
            )}
          </div>

          <div className="space-y-3 text-sm text-zinc-700 dark:text-zinc-300">
            <div className="flex items-center gap-3">
              <Briefcase className="w-4 h-4 text-zinc-400 shrink-0" />
              <span>{profileUser.work || 'No workplace listed'}</span>
            </div>
            <div className="flex items-center gap-3">
              <GraduationCap className="w-4 h-4 text-zinc-400 shrink-0" />
              <span>{profileUser.education || 'No school or university listed'}</span>
            </div>
            <div className="flex items-center gap-3">
              <MapPin className="w-4 h-4 text-zinc-400 shrink-0" />
              <span>{profileUser.city ? `Lives in ${profileUser.city}` : 'No city listed'}</span>
            </div>
            <div className="flex items-center gap-3">
              <Heart className="w-4 h-4 text-zinc-400 shrink-0" />
              <span>{profileUser.relationshipStatus || 'Relationship status not specified'}</span>
            </div>
            <div className="flex items-center gap-3">
              <Calendar className="w-4 h-4 text-zinc-400 shrink-0" />
              <span>Joined {formatJoinDate(profileUser.joinedAt)}</span>
            </div>
          </div>
        </section>
      )}

      {/* Friends Tab */}
      {subTab === 'friends' && (
        <section className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-base font-bold">
            Friends ({(profileUser.friends ?? []).length})
          </h2>
          {!canViewFriendsList ? (
            <div className="py-6 text-center text-sm text-zinc-500 inline-flex flex-col items-center w-full gap-2">
              <Lock className="w-5 h-5" />
              <span>This user&apos;s friends list is private.</span>
            </div>
          ) : profileFriendsList.length === 0 ? (
            <p className="text-sm text-zinc-500">No friends added yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {profileFriendsList.map((f) => (
                <button
                  key={f.uid}
                  type="button"
                  onClick={() => onViewProfile(f.uid)}
                  className="p-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 flex items-center gap-3 text-left transition-colors"
                >
                  <Avatar src={f.photoURL} name={f.displayName} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{f.displayName}</p>
                    <p className="text-xs text-zinc-500 truncate">{f.city || `@${f.username}`}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Photos & Videos Grid Gallery */}
      {subTab === 'media' && (
        <section className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
          <h2 className="font-display text-base font-bold">
            Photos &amp; Videos ({mediaPosts.length})
          </h2>
          {mediaPosts.length === 0 ? (
            <p className="text-sm text-zinc-500">No photos or videos shared yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {mediaPosts.map((p) => {
                const src = p.mediaURLs?.[0] || p.mediaURL;
                if (!src) return null;
                return (
                  <div
                    key={p.id}
                    className="relative aspect-square rounded-2xl overflow-hidden bg-zinc-100 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800"
                  >
                    {p.mediaType === 'video' ? (
                      <>
                        <video
                          src={src}
                          muted
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/65 text-white flex items-center justify-center">
                          <Film className="w-3.5 h-3.5" />
                        </span>
                      </>
                    ) : (
                      <img
                        src={src}
                        alt={p.text || 'Gallery item'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Edit About Modal */}
      {editingAbout && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit profile details"
        >
          <form
            onSubmit={handleSaveAbout}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-3.5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Edit Profile Bio &amp; About</h3>
              <button
                type="button"
                onClick={() => setEditingAbout(false)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Bio
              </label>
              <textarea
                rows={2}
                maxLength={220}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell people a bit about yourself..."
                className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Work
                </label>
                <input
                  type="text"
                  value={work}
                  onChange={(e) => setWork(e.target.value)}
                  placeholder="Designer at Studio"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Education
                </label>
                <input
                  type="text"
                  value={education}
                  onChange={(e) => setEducation(e.target.value)}
                  placeholder="State University"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Current City
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="San Francisco, CA"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Relationship Status
                </label>
                <select
                  value={relationshipStatus}
                  onChange={(e) => setRelationshipStatus(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">Not specified</option>
                  <option value="Single">Single</option>
                  <option value="In a relationship">In a relationship</option>
                  <option value="Married">Married</option>
                  <option value="It's complicated">It&apos;s complicated</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingAbout(false)}
                className="min-h-[42px] px-4 rounded-xl text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAbout}
                className="min-h-[42px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                {savingAbout && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Save</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
