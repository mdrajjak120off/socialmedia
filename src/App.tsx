import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Home,
  Tv,
  Users,
  Bell,
  Menu,
  MessageCircle,
  Search,
  Sun,
  Moon,
  LogIn,
  ShieldCheck,
  Sparkles,
  X,
  Ban,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  auth,
  db,
  firebaseConfig,
  isFirebaseConfigured,
  isOfflineFirestoreError,
  testFirestoreConnection,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { Avatar } from './components/Avatar';
import { AuthModal } from './components/AuthModal';
import { CreatePostBox } from './components/CreatePostBox';
import { FeedSkeleton } from './components/FeedSkeleton';
import { FirebaseSetupGuide } from './components/FirebaseSetupGuide';
import { FriendsView } from './components/FriendsView';
import { MenuSettingsView } from './components/MenuSettingsView';
import { MessengerDrawer } from './components/MessengerDrawer';
import { NotificationsView } from './components/NotificationsView';
import { PostCard } from './components/PostCard';
import { ProfileView } from './components/ProfileView';
import { ReelsView } from './components/ReelsView';
import { StoriesBar } from './components/StoriesBar';
import { ToastContainer } from './components/ToastContainer';
import { EMPTY_REACTION_COUNTS } from './utils/formatters';
import type {
  AppTab,
  MediaFilter,
  NotificationItem,
  Post,
  Story,
  ToastMessage,
  UserProfile,
} from './types';

function mapUserDoc(uid: string, data: Record<string, unknown>): UserProfile {
  const privacy = (data.privacy as Partial<UserProfile['privacy']>) ?? {};
  const prefs = (data.preferences as Partial<UserProfile['preferences']>) ?? {};
  return {
    uid,
    displayName: String(data.displayName ?? 'Creator'),
    username: String(data.username ?? uid.slice(0, 8)),
    email: (data.email as string) ?? null,
    photoURL: (data.photoURL as string) ?? null,
    coverURL: (data.coverURL as string) ?? null,
    bio: String(data.bio ?? ''),
    work: String(data.work ?? ''),
    education: String(data.education ?? ''),
    city: String(data.city ?? ''),
    relationshipStatus: String(data.relationshipStatus ?? ''),
    joinedAt: (data.joinedAt as UserProfile['joinedAt']) ?? null,
    lastActiveAt: (data.lastActiveAt as UserProfile['lastActiveAt']) ?? null,
    isOnline: Boolean(data.isOnline),
    banned: Boolean(data.banned),
    friends: Array.isArray(data.friends) ? (data.friends as string[]) : [],
    friendRequestsSent: Array.isArray(data.friendRequestsSent)
      ? (data.friendRequestsSent as string[])
      : [],
    friendRequestsReceived: Array.isArray(data.friendRequestsReceived)
      ? (data.friendRequestsReceived as string[])
      : [],
    blockedUsers: Array.isArray(data.blockedUsers) ? (data.blockedUsers as string[]) : [],
    savedPosts: Array.isArray(data.savedPosts) ? (data.savedPosts as string[]) : [],
    privacy: {
      defaultPostAudience: privacy.defaultPostAudience ?? 'public',
      whoCanSendRequests: privacy.whoCanSendRequests ?? 'everyone',
      friendsListVisibility: privacy.friendsListVisibility ?? 'public',
    },
    preferences: {
      theme: prefs.theme ?? 'dark',
      notifyLikes: prefs.notifyLikes ?? true,
      notifyComments: prefs.notifyComments ?? true,
      notifyFriendRequests: prefs.notifyFriendRequests ?? true,
      notifyMessages: prefs.notifyMessages ?? true,
    },
  };
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'dark';
    const saved = localStorage.getItem('verve-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [viewedProfileId, setViewedProfileId] = useState<string | null>(null);
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [feedLoading, setFeedLoading] = useState(isFirebaseConfigured);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [firestoreOffline, setFirestoreOffline] = useState(false);

  const [messengerOpen, setMessengerOpen] = useState(false);
  const [chatPartner, setChatPartner] = useState<UserProfile | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('verve-theme', theme);
  }, [theme]);

  const addToast = useCallback(
    (type: ToastMessage['type'], message: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Auth subscription & Firestore user profile provisioning
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthReady(true);
      setFeedLoading(false);
      return;
    }

    testFirestoreConnection().then((status) => {
      setFirestoreOffline(status === 'offline');
    });

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (firebaseUser && db) {
        const userRef = doc(db, 'users', firebaseUser.uid);
        try {
          const snap = await getDoc(userRef);
          setFirestoreOffline(false);
          if (!snap.exists()) {
            const baseName =
              firebaseUser.displayName ||
              firebaseUser.email?.split('@')[0] ||
              'Creator';
            const cleanUsername = `${baseName
              .toLowerCase()
              .replace(/[^a-z0-9]/g, '')
              .slice(0, 12)}${firebaseUser.uid.slice(0, 4)}`;

            await setDoc(userRef, {
              uid: firebaseUser.uid,
              displayName: baseName,
              username: cleanUsername || firebaseUser.uid.slice(0, 8),
              email: firebaseUser.email ?? null,
              photoURL: firebaseUser.photoURL ?? null,
              coverURL: null,
              bio: '',
              work: '',
              education: '',
              city: '',
              relationshipStatus: '',
              joinedAt: serverTimestamp(),
              lastActiveAt: serverTimestamp(),
              isOnline: true,
              banned: false,
              friends: [],
              friendRequestsSent: [],
              friendRequestsReceived: [],
              blockedUsers: [],
              savedPosts: [],
              privacy: {
                defaultPostAudience: 'public',
                whoCanSendRequests: 'everyone',
                friendsListVisibility: 'public',
              },
              preferences: {
                theme,
                notifyLikes: true,
                notifyComments: true,
                notifyFriendRequests: true,
                notifyMessages: true,
              },
            });
          } else {
            await updateDoc(userRef, {
              isOnline: true,
              lastActiveAt: serverTimestamp(),
            }).catch(() => {});
          }
        } catch (err) {
          if (isOfflineFirestoreError(err)) {
            setFirestoreOffline(true);
          } else {
            handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
          }
        }
      }
    });

    return unsubscribe;
  }, []);

  // Mark offline on unload
  useEffect(() => {
    if (!user || !db) return;
    const handleUnload = () => {
      if (!db || !user) return;
      updateDoc(doc(db, 'users', user.uid), {
        isOnline: false,
        lastActiveAt: serverTimestamp(),
      }).catch(() => {});
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, [user]);

  // Real-time Users listener
  useEffect(() => {
    if (!isFirebaseConfigured || !db) return;
    const usersQuery = query(collection(db, 'users'), limit(100));
    const unsubscribe = onSnapshot(
      usersQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => mapUserDoc(d.id, d.data()));
        setAllUsers(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'users');
      }
    );
    return unsubscribe;
  }, []);

  // Real-time Posts listener
  useEffect(() => {
    if (!isFirebaseConfigured || !db) {
      setFeedLoading(false);
      return;
    }

    setFeedLoading(true);
    setFeedError(null);
    const postsPath = 'posts';
    const feedQuery = query(
      collection(db, postsPath),
      orderBy('timestamp', 'desc'),
      limit(60)
    );

    const unsubscribe = onSnapshot(
      feedQuery,
      (snapshot) => {
        const nextPosts: Post[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const mediaURLs = Array.isArray(data.mediaURLs)
            ? (data.mediaURLs as string[])
            : data.mediaURL
            ? [String(data.mediaURL)]
            : [];
          return {
            id: docSnap.id,
            text: String(data.text ?? ''),
            mediaURL: data.mediaURL ?? mediaURLs[0] ?? null,
            mediaURLs,
            mediaType:
              data.mediaType === 'image' || data.mediaType === 'video'
                ? data.mediaType
                : 'none',
            storagePaths: Array.isArray(data.storagePaths)
              ? (data.storagePaths as string[])
              : data.storagePath
              ? [String(data.storagePath)]
              : [],
            privacy:
              data.privacy === 'friends' || data.privacy === 'only_me'
                ? data.privacy
                : 'public',
            feeling: data.feeling ?? null,
            bgColor: data.bgColor ?? null,
            sharedFrom: data.sharedFrom ?? null,
            userId: String(data.userId ?? ''),
            userName: String(data.userName ?? 'Creator'),
            userPhoto: data.userPhoto ?? null,
            userEmail: data.userEmail ?? null,
            timestamp: data.timestamp ?? null,
            likesCount: Number(data.likesCount ?? 0),
            reactionCounts: {
              ...EMPTY_REACTION_COUNTS,
              ...(data.reactionCounts ?? {}),
            },
            commentsCount: Number(data.commentsCount ?? 0),
          };
        });
        setPosts(nextPosts);
        setFirestoreOffline(false);
        setFeedLoading(false);
      },
      (error) => {
        if (isOfflineFirestoreError(error)) {
          setFirestoreOffline(true);
        } else {
          handleFirestoreError(error, OperationType.LIST, postsPath);
          setFeedError('Unable to load the feed. Check your Firestore rules and connection.');
        }
        setFeedLoading(false);
      }
    );

    return unsubscribe;
  }, []);

  // Real-time 24h Stories listener
  useEffect(() => {
    if (!isFirebaseConfigured || !db) return;
    const storiesQuery = query(
      collection(db, 'stories'),
      orderBy('timestamp', 'desc'),
      limit(40)
    );

    const unsubscribe = onSnapshot(
      storiesQuery,
      (snapshot) => {
        const now = Date.now();
        const list: Story[] = snapshot.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId ?? ''),
              userName: String(data.userName ?? 'Creator'),
              userPhoto: data.userPhoto ?? null,
              mediaURL: String(data.mediaURL ?? ''),
              mediaType: (data.mediaType === 'video' ? 'video' : 'image') as 'image' | 'video',
              caption: data.caption ? String(data.caption) : undefined,
              textColor: data.textColor ? String(data.textColor) : undefined,
              timestamp: data.timestamp ?? null,
              expiresAt: Number(data.expiresAt ?? 0),
            };
          })
          .filter((s) => s.mediaURL && s.expiresAt > now);
        setStories(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'stories');
      }
    );

    return unsubscribe;
  }, []);

  // Real-time Notifications listener for current user
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !user) {
      setNotifications([]);
      return;
    }

    const notifQuery = query(
      collection(db, 'notifications'),
      where('toUserId', '==', user.uid),
      limit(40)
    );

    const unsubscribe = onSnapshot(
      notifQuery,
      (snapshot) => {
        const list: NotificationItem[] = snapshot.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              toUserId: String(data.toUserId ?? ''),
              fromUserId: String(data.fromUserId ?? ''),
              fromUserName: String(data.fromUserName ?? 'Someone'),
              fromUserPhoto: data.fromUserPhoto ?? null,
              type: data.type ?? 'reaction',
              postId: data.postId ?? null,
              message: String(data.message ?? ''),
              read: Boolean(data.read),
              timestamp: data.timestamp ?? null,
            };
          })
          .sort((a, b) => {
            const aTime =
              a.timestamp && typeof (a.timestamp as { toMillis?: () => number }).toMillis === 'function'
                ? (a.timestamp as { toMillis: () => number }).toMillis()
                : 0;
            const bTime =
              b.timestamp && typeof (b.timestamp as { toMillis?: () => number }).toMillis === 'function'
                ? (b.timestamp as { toMillis: () => number }).toMillis()
                : 0;
            return bTime - aTime;
          });
        setNotifications(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'notifications');
      }
    );

    return unsubscribe;
  }, [user]);

  const currentUserProfile = useMemo(() => {
    if (!user) return null;
    const existing = allUsers.find((u) => u.uid === user.uid);
    if (existing) return existing;
    const fallbackName = user.displayName || user.email?.split('@')[0] || 'Creator';
    return mapUserDoc(user.uid, {
      displayName: fallbackName,
      username: user.email?.split('@')[0] || user.uid.slice(0, 8),
      email: user.email ?? null,
      photoURL: user.photoURL ?? null,
      isOnline: true,
    });
  }, [user, allUsers]);

  // Sync theme preference when user profile loads
  useEffect(() => {
    if (currentUserProfile?.preferences?.theme) {
      setTheme(currentUserProfile.preferences.theme);
    }
  }, [currentUserProfile?.preferences?.theme]);

  const handleSignOut = async () => {
    if (!auth) return;
    try {
      if (user && db) {
        await updateDoc(doc(db, 'users', user.uid), {
          isOnline: false,
          lastActiveAt: serverTimestamp(),
        }).catch(() => {});
      }
      await signOut(auth);
      setActiveTab('home');
      addToast('info', 'Signed out.');
    } catch {
      addToast('error', 'Could not sign out.');
    }
  };

  // Privacy & Block filtered posts
  const visiblePosts = useMemo(() => {
    const myUid = user?.uid ?? null;
    const myFriends = new Set(currentUserProfile?.friends ?? []);
    const myBlocked = new Set(currentUserProfile?.blockedUsers ?? []);

    return posts.filter((post) => {
      if (myBlocked.has(post.userId)) return false;

      const authorProfile = allUsers.find((u) => u.uid === post.userId);
      if (authorProfile?.banned) return false;
      if (myUid && authorProfile?.blockedUsers?.includes(myUid)) return false;

      if (post.userId === myUid) return true;
      if (post.privacy === 'public') return true;
      if (post.privacy === 'friends') return myFriends.has(post.userId);
      return false;
    });
  }, [posts, user, currentUserProfile, allUsers]);

  const filteredPosts = useMemo(() => {
    let list = visiblePosts;
    if (mediaFilter === 'text') list = list.filter((p) => p.mediaType === 'none');
    else if (mediaFilter !== 'all') list = list.filter((p) => p.mediaType === mediaFilter);

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          p.text.toLowerCase().includes(q) ||
          p.userName.toLowerCase().includes(q)
      );
    }
    return list;
  }, [visiblePosts, mediaFilter, searchQuery]);

  const matchingUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allUsers
      .filter(
        (u) =>
          !u.banned &&
          (u.displayName.toLowerCase().includes(q) ||
            u.username.toLowerCase().includes(q) ||
            u.city.toLowerCase().includes(q))
      )
      .slice(0, 5);
  }, [allUsers, searchQuery]);

  const visibleNotifications = useMemo(() => {
    const prefs = currentUserProfile?.preferences;
    if (!prefs) return notifications;
    return notifications.filter((n) => {
      if (n.type === 'reaction' && prefs.notifyLikes === false) return false;
      if (n.type === 'comment' && prefs.notifyComments === false) return false;
      if (
        (n.type === 'friend_request' || n.type === 'friend_accept') &&
        prefs.notifyFriendRequests === false
      ) {
        return false;
      }
      if (n.type === 'message' && prefs.notifyMessages === false) return false;
      return true;
    });
  }, [notifications, currentUserProfile?.preferences]);

  const unreadNotifCount = visibleNotifications.filter((n) => !n.read).length;
  const pendingFriendsCount = currentUserProfile?.friendRequestsReceived?.length ?? 0;

  const openProfile = (userId: string) => {
    setViewedProfileId(userId);
    setActiveTab('profile');
    setSearchFocused(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openChatWith = (partner: UserProfile | null = null) => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setChatPartner(partner);
    setMessengerOpen(true);
  };

  const handleSelectNotification = async (notif: NotificationItem) => {
    if (db && !notif.read) {
      updateDoc(doc(db, 'notifications', notif.id), { read: true }).catch(() => {});
    }
    if (notif.type === 'friend_request' || notif.type === 'friend_accept') {
      setActiveTab('friends');
    } else if (notif.type === 'message') {
      const sender = allUsers.find((u) => u.uid === notif.fromUserId) ?? null;
      openChatWith(sender);
    } else if (notif.postId) {
      setActiveTab('home');
      window.setTimeout(() => {
        document.getElementById(`post-${notif.postId}`)?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  };

  const profileToDisplay = useMemo(() => {
    if (viewedProfileId) {
      return allUsers.find((u) => u.uid === viewedProfileId) ?? currentUserProfile;
    }
    return currentUserProfile;
  }, [viewedProfileId, allUsers, currentUserProfile]);

  const myFriendsList = useMemo(() => {
    const ids = new Set(currentUserProfile?.friends ?? []);
    return allUsers.filter((u) => ids.has(u.uid) && !u.banned);
  }, [allUsers, currentUserProfile]);

  const isAdmin = Boolean(
    user?.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  // If user is suspended by Admin
  if (currentUserProfile?.banned) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-7 text-center space-y-4">
          <Ban className="w-10 h-10 text-rose-600 mx-auto" />
          <h1 className="font-display text-xl font-bold">Account Suspended</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Your account has been suspended by a moderator. Please contact the administrator if you believe this was a mistake.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full min-h-[44px] rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-semibold"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-100/70 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 transition-colors">
      {/* Top Facebook-Style Header */}
      <header className="sticky top-0 z-30 h-14 bg-white/90 dark:bg-zinc-900/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-5 flex items-center justify-between gap-3">
          {/* Left: Brand Logo + Live Search */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 lg:flex-initial">
            <button
              type="button"
              onClick={() => {
                setActiveTab('home');
                setSearchQuery('');
              }}
              className="flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <span className="w-9 h-9 rounded-full bg-blue-600 text-white font-display font-extrabold text-lg flex items-center justify-center shadow-xs">
                V
              </span>
              <span className="hidden sm:inline font-display text-lg font-extrabold tracking-tight text-blue-600 dark:text-blue-400">
                Verve
              </span>
            </button>

            <div className="relative flex-1 max-w-[240px]">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search people or posts..."
                aria-label="Search users and posts"
                className="w-full h-9 pl-9 pr-7 rounded-full bg-zinc-100 dark:bg-zinc-800 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Live People Search Dropdown */}
              {searchFocused && searchQuery.trim().length > 0 && matchingUsers.length > 0 && (
                <div className="absolute left-0 right-0 top-11 z-40 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl p-1.5 space-y-0.5">
                  <p className="px-2.5 py-1 text-[11px] font-semibold text-zinc-400">
                    People
                  </p>
                  {matchingUsers.map((u) => (
                    <button
                      key={u.uid}
                      type="button"
                      onMouseDown={() => openProfile(u.uid)}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 text-left"
                    >
                      <Avatar src={u.photoURL} name={u.displayName} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{u.displayName}</p>
                        <p className="text-[11px] text-zinc-500 truncate">@{u.username}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Center: Desktop 5 Main Tabs */}
          <nav
            aria-label="Primary tabs"
            className="hidden lg:flex items-center gap-1 h-full"
          >
            {(
              [
                { key: 'home', icon: Home, label: 'Home' },
                { key: 'reels', icon: Tv, label: 'Watch' },
                {
                  key: 'friends',
                  icon: Users,
                  label: 'Friends',
                  badge: pendingFriendsCount,
                },
                {
                  key: 'notifications',
                  icon: Bell,
                  label: 'Alerts',
                  badge: unreadNotifCount,
                },
                { key: 'menu', icon: Menu, label: 'Menu' },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  aria-label={item.label}
                  title={item.label}
                  className={`relative h-12 px-7 rounded-xl flex items-center justify-center transition-colors ${
                    active
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {'badge' in item && item.badge > 0 && (
                    <span className="absolute top-1.5 right-4 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white font-mono text-[10px] font-bold flex items-center justify-center">
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 inset-x-3 h-[3px] rounded-full bg-blue-600 dark:bg-blue-400" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Messenger, Notifications Bell, Account */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openChatWith(null)}
              aria-label="Open Messenger"
              title="Messenger"
              className="w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 transition-colors"
            >
              <MessageCircle className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              aria-label="Notifications"
              title="Notifications"
              className="relative w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 transition-colors"
            >
              <Bell className="w-[18px] h-[18px]" />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white font-mono text-[10px] font-bold flex items-center justify-center border-2 border-white dark:border-zinc-900">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => openProfile(user.uid)}
                aria-label="Your profile"
                className="rounded-full p-0.5 hover:ring-2 hover:ring-blue-500 transition-all shrink-0"
              >
                <Avatar
                  src={currentUserProfile?.photoURL || user.photoURL}
                  name={currentUserProfile?.displayName || user.displayName || user.email}
                  size="sm"
                />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[38px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main 3-Column Facebook Shell */}
      <main className="max-w-7xl mx-auto px-3 sm:px-5 pt-4 pb-24 lg:pb-10">
        <div className="flex items-start gap-6">
          {/* Left Desktop Sidebar */}
          <aside className="hidden lg:flex lg:flex-col lg:w-64 shrink-0 sticky top-20 space-y-2">
            {user && currentUserProfile && (
              <button
                type="button"
                onClick={() => openProfile(user.uid)}
                className="w-full p-2.5 rounded-2xl hover:bg-zinc-200/70 dark:hover:bg-zinc-900 flex items-center gap-3 text-left transition-colors"
              >
                <Avatar
                  src={currentUserProfile.photoURL}
                  name={currentUserProfile.displayName}
                  size="sm"
                />
                <span className="text-sm font-semibold truncate">
                  {currentUserProfile.displayName}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className={`w-full min-h-[44px] px-3 rounded-2xl flex items-center gap-3 text-sm font-medium transition-colors ${
                activeTab === 'home'
                  ? 'bg-white dark:bg-zinc-900 text-blue-600 dark:text-blue-400 font-semibold shadow-2xs'
                  : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-900'
              }`}
            >
              <Home className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <span>News Feed</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('reels')}
              className={`w-full min-h-[44px] px-3 rounded-2xl flex items-center gap-3 text-sm font-medium transition-colors ${
                activeTab === 'reels'
                  ? 'bg-white dark:bg-zinc-900 text-blue-600 dark:text-blue-400 font-semibold shadow-2xs'
                  : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-900'
              }`}
            >
              <Tv className="w-5 h-5 text-rose-500" />
              <span>Watch &amp; Reels</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('friends')}
              className={`w-full min-h-[44px] px-3 rounded-2xl flex items-center justify-between text-sm font-medium transition-colors ${
                activeTab === 'friends'
                  ? 'bg-white dark:bg-zinc-900 text-blue-600 dark:text-blue-400 font-semibold shadow-2xs'
                  : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-900'
              }`}
            >
              <span className="flex items-center gap-3">
                <Users className="w-5 h-5 text-sky-500" />
                <span>Friends</span>
              </span>
              {pendingFriendsCount > 0 && (
                <span className="font-mono text-xs font-bold text-rose-600">
                  {pendingFriendsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => openChatWith(null)}
              className="w-full min-h-[44px] px-3 rounded-2xl flex items-center gap-3 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-900 transition-colors"
            >
              <MessageCircle className="w-5 h-5 text-indigo-500" />
              <span>Messenger</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('menu')}
              className={`w-full min-h-[44px] px-3 rounded-2xl flex items-center gap-3 text-sm font-medium transition-colors ${
                activeTab === 'menu'
                  ? 'bg-white dark:bg-zinc-900 text-blue-600 dark:text-blue-400 font-semibold shadow-2xs'
                  : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-900'
              }`}
            >
              <Menu className="w-5 h-5 text-zinc-500" />
              <span>Settings &amp; Menu</span>
            </button>

            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setTheme((p) => (p === 'dark' ? 'light' : 'dark'))}
                className="w-full min-h-[42px] px-3 rounded-2xl flex items-center justify-between text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-900"
              >
                <span>{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
                {theme === 'dark' ? (
                  <Moon className="w-4 h-4" />
                ) : (
                  <Sun className="w-4 h-4" />
                )}
              </button>
            </div>
          </aside>

          {/* Center Main Content Column */}
          <div className="flex-1 min-w-0 max-w-2xl mx-auto w-full space-y-4">
            {!isFirebaseConfigured && <FirebaseSetupGuide />}

            {isFirebaseConfigured && firestoreOffline && (
              <div
                role="status"
                className="rounded-3xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
                  <p className="font-semibold">Firestore database is currently offline</p>
                  <p className="opacity-85 mt-0.5">
                    Ensure Cloud Firestore Database is created and enabled in Firebase Console for{' '}
                    <code className="font-mono text-xs">{firebaseConfig.projectId}</code>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const status = await testFirestoreConnection();
                    setFirestoreOffline(status === 'offline');
                    if (status === 'online') {
                      addToast('success', 'Connected to Firestore!');
                    } else {
                      addToast('error', 'Still offline. Check Firebase Console -> Firestore Database.');
                    }
                  }}
                  className="min-h-[38px] px-4 rounded-xl bg-amber-900 text-white dark:bg-amber-200 dark:text-amber-950 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Retry Connection
                </button>
              </div>
            )}

            {activeTab === 'home' && (
              <>
                <StoriesBar
                  stories={stories}
                  currentUser={user}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onToast={addToast}
                  onViewProfile={openProfile}
                />

                <CreatePostBox
                  user={user}
                  userProfile={currentUserProfile}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onToast={addToast}
                />

                {/* Media Filter Tabs */}
                <div
                  role="tablist"
                  aria-label="Filter feed"
                  className="flex items-center gap-1 p-1 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
                >
                  {(
                    [
                      { key: 'all', label: 'All' },
                      { key: 'image', label: 'Photos' },
                      { key: 'video', label: 'Videos' },
                      { key: 'text', label: 'Text' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      role="tab"
                      type="button"
                      aria-selected={mediaFilter === tab.key}
                      onClick={() => setMediaFilter(tab.key)}
                      className={`flex-1 min-h-[38px] px-3 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                        mediaFilter === tab.key
                          ? 'bg-blue-600 text-white'
                          : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Newsfeed */}
                {!authReady || feedLoading ? (
                  <FeedSkeleton count={3} />
                ) : feedError ? (
                  <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 text-center text-sm font-semibold text-rose-600">
                    {feedError}
                  </div>
                ) : filteredPosts.length === 0 ? (
                  <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-10 text-center">
                    <Sparkles className="w-7 h-7 mx-auto text-zinc-400 mb-3" />
                    <h2 className="font-display text-base font-bold">
                      {posts.length === 0 ? 'No posts yet' : 'No matching posts'}
                    </h2>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-xs mx-auto">
                      Share a status, photo gallery, or short video above to kick off the feed.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {filteredPosts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        currentUser={user}
                        currentUserProfile={currentUserProfile}
                        onOpenAuth={() => setAuthModalOpen(true)}
                        onViewProfile={openProfile}
                        onToast={addToast}
                      />
                    ))}
                  </div>
                )}
              </>
            )}

            {activeTab === 'reels' && (
              <ReelsView
                posts={visiblePosts}
                currentUser={user}
                onOpenAuth={() => setAuthModalOpen(true)}
                onViewProfile={openProfile}
                onSelectPostComments={(postId) => {
                  setActiveTab('home');
                  window.setTimeout(() => {
                    document
                      .getElementById(`post-${postId}`)
                      ?.scrollIntoView({ behavior: 'smooth' });
                  }, 100);
                }}
                onToast={addToast}
              />
            )}

            {activeTab === 'friends' && (
              <FriendsView
                currentUser={user}
                currentUserProfile={currentUserProfile}
                allUsers={allUsers}
                onOpenAuth={() => setAuthModalOpen(true)}
                onViewProfile={openProfile}
                onOpenChat={openChatWith}
                onToast={addToast}
              />
            )}

            {activeTab === 'notifications' && (
              <NotificationsView
                currentUser={user}
                notifications={visibleNotifications}
                onOpenAuth={() => setAuthModalOpen(true)}
                onSelectNotification={handleSelectNotification}
                onToast={addToast}
              />
            )}

            {activeTab === 'menu' && (
              <MenuSettingsView
                currentUser={user}
                currentUserProfile={currentUserProfile}
                allUsers={allUsers}
                posts={posts}
                theme={theme}
                onToggleTheme={() => setTheme((p) => (p === 'dark' ? 'light' : 'dark'))}
                onOpenAuth={() => setAuthModalOpen(true)}
                onSignOut={handleSignOut}
                onViewProfile={openProfile}
                onToast={addToast}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileView
                profileUser={profileToDisplay}
                currentUser={user}
                currentUserProfile={currentUserProfile}
                allUsers={allUsers}
                posts={visiblePosts}
                onSignOut={handleSignOut}
                onOpenAuth={() => setAuthModalOpen(true)}
                onViewProfile={openProfile}
                onOpenChat={openChatWith}
                onToast={addToast}
              />
            )}
          </div>

          {/* Right Desktop Contacts & Status Rail */}
          <aside className="hidden xl:block xl:w-72 shrink-0 sticky top-20 space-y-4">
            {user && currentUserProfile ? (
              <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold text-zinc-700 dark:text-zinc-300">
                    Contacts
                  </h2>
                  <button
                    type="button"
                    onClick={() => openChatWith(null)}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Open Messenger
                  </button>
                </div>

                {myFriendsList.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-2">
                    Add friends in the Friends tab to chat directly from here.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {myFriendsList.slice(0, 10).map((f) => (
                      <button
                        key={f.uid}
                        type="button"
                        onClick={() => openChatWith(f)}
                        className="w-full p-2 rounded-2xl hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 text-left transition-colors"
                      >
                        <div className="relative">
                          <Avatar src={f.photoURL} name={f.displayName} size="sm" />
                          {f.isOnline && (
                            <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-zinc-900" />
                          )}
                        </div>
                        <span className="text-sm font-medium truncate">
                          {f.displayName}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-3">
                <h2 className="font-display text-base font-bold">Welcome to Verve</h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Sign in to post 24-hour stories, share photos &amp; reels, connect with friends, and chat in real time.
                </p>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="w-full min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  Sign In or Sign Up
                </button>
              </div>
            )}

            {isAdmin && (
              <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Admin Active</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('menu')}
                  className="text-xs font-semibold hover:underline"
                >
                  Moderation →
                </button>
              </div>
            )}
          </aside>
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar (Home, Watch/Reels, Friends, Notifications, Menu) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800 pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-14 max-w-lg mx-auto">
          {(
            [
              { key: 'home', icon: Home, label: 'Feed' },
              { key: 'reels', icon: Tv, label: 'Reels' },
              { key: 'friends', icon: Users, label: 'Friends', badge: pendingFriendsCount },
              { key: 'notifications', icon: Bell, label: 'Alerts', badge: unreadNotifCount },
              { key: 'menu', icon: Menu, label: 'Menu' },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`relative min-h-[44px] flex flex-col items-center justify-center transition-colors ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium tracking-tight mt-0.5">
                  {item.label}
                </span>
                {'badge' in item && item.badge > 0 && (
                  <span className="absolute top-1 right-3.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white font-mono text-[9px] font-bold flex items-center justify-center">
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Messenger Chat Drawer */}
      <MessengerDrawer
        isOpen={messengerOpen}
        onClose={() => setMessengerOpen(false)}
        currentUser={user}
        currentUserProfile={currentUserProfile}
        allUsers={allUsers}
        initialPartner={chatPartner}
        onToast={addToast}
      />

      {/* Authentication Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onToast={addToast}
      />

      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
