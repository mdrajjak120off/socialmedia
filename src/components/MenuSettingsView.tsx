import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  sendEmailVerification,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  arrayRemove,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import {
  Bookmark,
  Shield,
  Lock,
  Settings,
  Sun,
  Moon,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Ban,
  Check,
  Loader2,
  ChevronRight,
  User as UserIcon,
  Camera,
} from 'lucide-react';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../firebase';
import { getAuthErrorMessage } from '../utils/formatters';
import { uploadMediaFile } from '../utils/mediaUpload';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';
import type { Post, PostPrivacy, ReportItem, UserProfile } from '../types';

interface MenuSettingsViewProps {
  currentUser: User | null;
  currentUserProfile: UserProfile | null;
  allUsers: UserProfile[];
  posts: Post[];
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onViewProfile: (userId: string) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

type MenuSection = 'overview' | 'saved' | 'account' | 'privacy' | 'preferences' | 'admin';

export function MenuSettingsView({
  currentUser,
  currentUserProfile,
  allUsers,
  posts,
  theme,
  onToggleTheme,
  onOpenAuth,
  onSignOut,
  onViewProfile,
  onToast,
}: MenuSettingsViewProps) {
  const [section, setSection] = useState<MenuSection>('overview');

  // Account Form
  const [displayName, setDisplayName] = useState(
    currentUserProfile?.displayName ?? currentUser?.displayName ?? ''
  );
  const [username, setUsername] = useState(currentUserProfile?.username ?? '');
  const [bio, setBio] = useState(currentUserProfile?.bio ?? '');
  const [savingAccount, setSavingAccount] = useState(false);
  const [uploadingImage, setUploadingImage] = useState<'avatar' | 'cover' | null>(null);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  // Password Change
  const [newPassword, setNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);

  // Admin Reports Queue
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);

  const isAdmin = Boolean(
    currentUser?.email &&
      currentUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  useEffect(() => {
    if (currentUserProfile) {
      setDisplayName(currentUserProfile.displayName);
      setUsername(currentUserProfile.username);
      setBio(currentUserProfile.bio);
    }
  }, [currentUserProfile]);

  useEffect(() => {
    if (!db || !isAdmin || section !== 'admin') return;
    setReportsLoading(true);
    const reportsQuery = query(
      collection(db, 'reports'),
      orderBy('timestamp', 'desc'),
      limit(50)
    );
    const unsubscribe = onSnapshot(
      reportsQuery,
      (snap) => {
        const list: ReportItem[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            postId: String(data.postId ?? ''),
            postAuthorId: String(data.postAuthorId ?? ''),
            postAuthorName: String(data.postAuthorName ?? 'User'),
            postPreview: String(data.postPreview ?? ''),
            reportedBy: String(data.reportedBy ?? ''),
            reporterName: String(data.reporterName ?? 'User'),
            reason: String(data.reason ?? ''),
            status: (data.status as ReportItem['status']) || 'pending',
            timestamp: data.timestamp ?? null,
          };
        });
        setReports(list);
        setReportsLoading(false);
      },
      (err) => {
        setReportsLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'reports');
      }
    );
    return unsubscribe;
  }, [isAdmin, section]);

  if (!currentUser || !currentUserProfile) {
    return (
      <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold">Menu &amp; Preferences</h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Sign in to access saved posts, privacy settings, and account controls.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[42px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-2"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onOpenAuth}
          className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
        >
          Sign In or Create Account
        </button>
      </div>
    );
  }

  const savedPostsList = posts.filter((p) =>
    (currentUserProfile.savedPosts ?? []).includes(p.id)
  );
  const blockedUsersList = allUsers.filter((u) =>
    (currentUserProfile.blockedUsers ?? []).includes(u.uid)
  );

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!db) return;
    setSavingAccount(true);
    try {
      const cleanName = displayName.trim() || currentUserProfile.displayName;
      const cleanUser =
        username
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_.-]/g, '') || currentUserProfile.username;

      await updateDoc(doc(db, 'users', currentUser.uid), {
        displayName: cleanName,
        username: cleanUser,
        bio: bio.trim().slice(0, 220),
      });
      await updateProfile(currentUser, { displayName: cleanName }).catch(() => {});
      onToast('success', 'Account details saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
      onToast('error', 'Failed to update account details.');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleUploadAccountMedia = async (
    e: ChangeEvent<HTMLInputElement>,
    kind: 'avatar' | 'cover'
  ) => {
    const file = e.target.files?.[0];
    if (!file || !db || !currentUser) return;
    if (!file.type.startsWith('image/')) {
      onToast('error', 'Please select a valid image file.');
      return;
    }

    setUploadingImage(kind);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const res = await uploadMediaFile(
        file,
        `profiles/${currentUser.uid}/${kind}_${Date.now()}_${safeName}`
      );
      if (kind === 'avatar') {
        await updateDoc(doc(db, 'users', currentUser.uid), { photoURL: res.url });
        if (res.url.startsWith('http')) {
          await updateProfile(currentUser, { photoURL: res.url }).catch(() => {});
        }
        onToast('success', 'Profile picture updated.');
      } else {
        await updateDoc(doc(db, 'users', currentUser.uid), { coverURL: res.url });
        onToast('success', 'Cover photo updated.');
      }
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Could not upload image.'
      );
    } finally {
      setUploadingImage(null);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      onToast('error', 'New password must be at least 6 characters.');
      return;
    }
    setChangingPassword(true);
    try {
      await updatePassword(currentUser, newPassword);
      setNewPassword('');
      onToast('success', 'Password updated successfully.');
    } catch (err) {
      onToast('error', getAuthErrorMessage(err));
    } finally {
      setChangingPassword(false);
    }
  };

  const handleSendVerification = async () => {
    setSendingVerification(true);
    try {
      await sendEmailVerification(currentUser);
      onToast('success', 'Verification email sent! Check your inbox.');
    } catch (err) {
      onToast('error', getAuthErrorMessage(err));
    } finally {
      setSendingVerification(false);
    }
  };

  const updatePrivacy = async (
    patch: Partial<UserProfile['privacy']>
  ) => {
    if (!db) return;
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        privacy: { ...currentUserProfile.privacy, ...patch },
      });
      onToast('success', 'Privacy setting updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
      onToast('error', 'Could not update privacy setting.');
    }
  };

  const updatePreferences = async (
    patch: Partial<UserProfile['preferences']>
  ) => {
    if (!db) return;
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        preferences: { ...currentUserProfile.preferences, ...patch },
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
    }
  };

  const handleUnblock = async (targetUid: string) => {
    if (!db) return;
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        blockedUsers: arrayRemove(targetUid),
      });
      onToast('info', 'User unblocked.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
    }
  };

  // Admin moderation actions
  const handleAdminDeleteReportedPost = async (report: ReportItem) => {
    if (!db || !isAdmin) return;
    try {
      await deleteDoc(doc(db, 'posts', report.postId)).catch(() => {});
      await updateDoc(doc(db, 'reports', report.id), { status: 'resolved' });
      onToast('success', 'Reported post deleted and report resolved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${report.postId}`);
      onToast('error', 'Could not delete reported post.');
    }
  };

  const handleAdminDismissReport = async (reportId: string) => {
    if (!db || !isAdmin) return;
    try {
      await updateDoc(doc(db, 'reports', reportId), { status: 'dismissed' });
      onToast('info', 'Report dismissed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reports/${reportId}`);
    }
  };

  const handleAdminToggleBan = async (target: UserProfile) => {
    if (!db || !isAdmin || target.uid === currentUser.uid) return;
    try {
      const nextBan = !target.banned;
      await updateDoc(doc(db, 'users', target.uid), { banned: nextBan });
      onToast(
        'info',
        nextBan ? `${target.displayName} suspended.` : `${target.displayName} reinstated.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
      onToast('error', 'Could not update user status.');
    }
  };

  return (
    <div className="space-y-4">
      {section !== 'overview' && (
        <button
          type="button"
          onClick={() => setSection('overview')}
          className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline px-1"
        >
          ← Back to Menu
        </button>
      )}

      {/* Overview Menu */}
      {section === 'overview' && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => onViewProfile(currentUser.uid)}
            className="w-full rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Avatar
                src={currentUserProfile.photoURL}
                name={currentUserProfile.displayName}
                size="lg"
              />
              <div className="min-w-0">
                <p className="font-display text-base font-bold truncate">
                  {currentUserProfile.displayName}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  View your Facebook-style profile
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-zinc-400 shrink-0" />
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setSection('saved')}
              className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 flex items-center gap-3 text-left hover:border-blue-500/60 transition-colors"
            >
              <Bookmark className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <div>
                <p className="text-sm font-semibold">Saved Posts</p>
                <p className="text-xs text-zinc-500 font-mono tabular-nums">
                  {savedPostsList.length} saved
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSection('account')}
              className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 flex items-center gap-3 text-left hover:border-blue-500/60 transition-colors"
            >
              <UserIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <p className="text-sm font-semibold">Account Settings</p>
                <p className="text-xs text-zinc-500">Name, password &amp; email</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSection('privacy')}
              className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 flex items-center gap-3 text-left hover:border-blue-500/60 transition-colors"
            >
              <Lock className="w-5 h-5 text-amber-500 shrink-0" />
              <div>
                <p className="text-sm font-semibold">Privacy &amp; Blocking</p>
                <p className="text-xs text-zinc-500">Audience &amp; blocked users</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSection('preferences')}
              className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 flex items-center gap-3 text-left hover:border-blue-500/60 transition-colors"
            >
              <Settings className="w-5 h-5 text-zinc-600 dark:text-zinc-300 shrink-0" />
              <div>
                <p className="text-sm font-semibold">Preferences &amp; Alerts</p>
                <p className="text-xs text-zinc-500">Theme &amp; notifications</p>
              </div>
            </button>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setSection('admin')}
              className="w-full rounded-3xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 p-4 flex items-center justify-between gap-3 hover:opacity-95 transition-opacity text-left"
            >
              <div className="flex items-center gap-3">
                <Shield className="w-5 h-5 text-rose-400 dark:text-rose-600 shrink-0" />
                <div>
                  <p className="font-display text-sm font-bold">Super Admin Control Panel</p>
                  <p className="text-xs opacity-80">
                    Manage users, reported posts queue &amp; moderation
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 opacity-80" />
            </button>
          )}

          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[46px] rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-sm font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      )}

      {/* Saved Posts */}
      {section === 'saved' && (
        <div className="space-y-4">
          <h2 className="font-display text-lg font-bold px-1">
            Saved Posts ({savedPostsList.length})
          </h2>
          {savedPostsList.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-8 text-center text-sm text-zinc-500">
              Tap the bookmark icon on any post to save it here for later.
            </div>
          ) : (
            savedPostsList.map((post) => (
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

      {/* Account Settings */}
      {section === 'account' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
            <h2 className="font-display text-base font-bold">Profile Media</h2>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => handleUploadAccountMedia(e, 'avatar')}
              className="hidden"
            />
            <input
              ref={coverInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => handleUploadAccountMedia(e, 'cover')}
              className="hidden"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar
                  src={currentUserProfile.photoURL}
                  name={currentUserProfile.displayName}
                  size="lg"
                />
                <div>
                  <p className="text-sm font-semibold">Profile Picture &amp; Cover</p>
                  <p className="text-xs text-zinc-500">Update your timeline appearance</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingImage !== null}
                  onClick={() => avatarInputRef.current?.click()}
                  className="min-h-[38px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {uploadingImage === 'avatar' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>Change Avatar</span>
                </button>
                <button
                  type="button"
                  disabled={uploadingImage !== null}
                  onClick={() => coverInputRef.current?.click()}
                  className="min-h-[38px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {uploadingImage === 'cover' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>Change Cover</span>
                </button>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSaveAccount}
            className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4"
          >
            <h2 className="font-display text-base font-bold">Account &amp; Profile</h2>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono"
              />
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
                className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={savingAccount}
              className="min-h-[42px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              {savingAccount && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save Changes</span>
            </button>
          </form>

          {/* Email Verification & Password */}
          <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
            <h3 className="font-display text-base font-bold">Security &amp; Email</h3>
            <div className="flex items-center justify-between gap-3 flex-wrap p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800">
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{currentUser.email}</p>
                <p className="text-xs text-zinc-500 inline-flex items-center gap-1 mt-0.5">
                  {currentUser.emailVerified ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Email verified</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                      <span>Email not verified</span>
                    </>
                  )}
                </p>
              </div>
              {!currentUser.emailVerified && (
                <button
                  type="button"
                  onClick={handleSendVerification}
                  disabled={sendingVerification}
                  className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
                >
                  {sendingVerification ? 'Sending...' : 'Verify Email'}
                </button>
              )}
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Change Password
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 6 chars)"
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                />
                <button
                  type="submit"
                  disabled={changingPassword || newPassword.length < 6}
                  className="min-h-[42px] px-4 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold disabled:opacity-40"
                >
                  {changingPassword ? 'Updating...' : 'Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Privacy & Blocking */}
      {section === 'privacy' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
            <h2 className="font-display text-base font-bold">Privacy &amp; Audience</h2>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Default post audience</p>
                <p className="text-xs text-zinc-500">Who can see your new posts by default</p>
              </div>
              <select
                value={currentUserProfile.privacy?.defaultPostAudience ?? 'public'}
                onChange={(e) =>
                  updatePrivacy({ defaultPostAudience: e.target.value as PostPrivacy })
                }
                className="min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold"
              >
                <option value="public">Public</option>
                <option value="friends">Friends</option>
                <option value="only_me">Only Me</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Who can send friend requests</p>
                <p className="text-xs text-zinc-500">Control incoming connection requests</p>
              </div>
              <select
                value={currentUserProfile.privacy?.whoCanSendRequests ?? 'everyone'}
                onChange={(e) =>
                  updatePrivacy({
                    whoCanSendRequests: e.target.value as 'everyone' | 'friends_of_friends',
                  })
                }
                className="min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold"
              >
                <option value="everyone">Everyone</option>
                <option value="friends_of_friends">Friends of Friends</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Who can see your Friends list</p>
                <p className="text-xs text-zinc-500">Visibility on your profile Friends tab</p>
              </div>
              <select
                value={currentUserProfile.privacy?.friendsListVisibility ?? 'public'}
                onChange={(e) =>
                  updatePrivacy({ friendsListVisibility: e.target.value as PostPrivacy })
                }
                className="min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold"
              >
                <option value="public">Public</option>
                <option value="friends">Friends</option>
                <option value="only_me">Only Me</option>
              </select>
            </div>
          </div>

          <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-3">
            <h3 className="font-display text-base font-bold">
              Blocking Manager ({blockedUsersList.length})
            </h3>
            {blockedUsersList.length === 0 ? (
              <p className="text-xs text-zinc-500">You have not blocked any users.</p>
            ) : (
              <div className="space-y-2">
                {blockedUsersList.map((u) => (
                  <div
                    key={u.uid}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={u.photoURL} name={u.displayName} size="sm" />
                      <span className="text-sm font-medium truncate">{u.displayName}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUnblock(u.uid)}
                      className="min-h-[36px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* App Preferences & Notifications */}
      {section === 'preferences' && (
        <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
          <h2 className="font-display text-base font-bold">Preferences &amp; Notifications</h2>

          <div className="flex items-center justify-between gap-3 py-1">
            <div>
              <p className="text-sm font-medium">Appearance</p>
              <p className="text-xs text-zinc-500">Switch between Light and Dark mode</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = theme === 'dark' ? 'light' : 'dark';
                onToggleTheme();
                updatePreferences({ theme: next });
              }}
              className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-2"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
            </button>
          </div>

          {(
            [
              { key: 'notifyLikes', label: 'Reaction notifications' },
              { key: 'notifyComments', label: 'Comment & reply notifications' },
              { key: 'notifyFriendRequests', label: 'Friend request alerts' },
              { key: 'notifyMessages', label: 'Messenger alerts' },
            ] as const
          ).map((item) => {
            const enabled = currentUserProfile.preferences?.[item.key] ?? true;
            return (
              <label
                key={item.key}
                className="flex items-center justify-between gap-3 py-1 cursor-pointer"
              >
                <span className="text-sm font-medium">{item.label}</span>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => updatePreferences({ [item.key]: e.target.checked })}
                  className="w-5 h-5 accent-blue-600 rounded"
                />
              </label>
            );
          })}
        </div>
      )}

      {/* Super Admin Control Panel */}
      {section === 'admin' && isAdmin && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5">
            <h2 className="font-display text-lg font-bold">Super Admin Dashboard</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Signed in as {currentUser.email}
            </p>
            <div className="grid grid-cols-3 gap-3 mt-4">
              <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800">
                <p className="text-xs text-zinc-500">Total Users</p>
                <p className="font-mono text-xl font-bold tabular-nums mt-1">
                  {allUsers.length}
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800">
                <p className="text-xs text-zinc-500">Total Posts</p>
                <p className="font-mono text-xl font-bold tabular-nums mt-1">
                  {posts.length}
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800">
                <p className="text-xs text-zinc-500">Open Reports</p>
                <p className="font-mono text-xl font-bold tabular-nums text-rose-600 mt-1">
                  {reports.filter((r) => r.status === 'pending').length}
                </p>
              </div>
            </div>
          </div>

          {/* Reported Posts Queue */}
          <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-3">
            <h3 className="font-display text-base font-bold">Reported Posts Queue</h3>
            {reportsLoading ? (
              <p className="text-xs text-zinc-500">Loading reports...</p>
            ) : reports.filter((r) => r.status === 'pending').length === 0 ? (
              <p className="text-xs text-zinc-500">No pending reports in queue.</p>
            ) : (
              <div className="space-y-2.5">
                {reports
                  .filter((r) => r.status === 'pending')
                  .map((report) => (
                    <div
                      key={report.id}
                      className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-rose-600 dark:text-rose-400">
                          {report.reason}
                        </span>
                        <span className="text-zinc-500">by {report.reporterName}</span>
                      </div>
                      <p className="text-xs text-zinc-700 dark:text-zinc-300">
                        <strong>{report.postAuthorName}:</strong> {report.postPreview}
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleAdminDeleteReportedPost(report)}
                          className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Post</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdminDismissReport(report.id)}
                          className="min-h-[34px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Dismiss</span>
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* User Moderation (Ban / Suspend) */}
          <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-3">
            <h3 className="font-display text-base font-bold">User Management</h3>
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {allUsers
                .filter((u) => u.uid !== currentUser.uid)
                .map((u) => (
                  <div
                    key={u.uid}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={u.photoURL} name={u.displayName} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{u.displayName}</p>
                        <p className="text-xs text-zinc-500 truncate">{u.email}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAdminToggleBan(u)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1 shrink-0 ${
                        u.banned
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{u.banned ? 'Reinstate' : 'Suspend'}</span>
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
