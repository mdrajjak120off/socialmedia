import { useEffect, useRef, useState, type FormEvent } from 'react';
import { type User } from 'firebase/auth';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import {
  ThumbsUp,
  MessageCircle,
  Trash2,
  Share2,
  Send,
  Loader2,
  ImageOff,
  ShieldCheck,
  Globe,
  Users,
  Lock,
  Bookmark,
  Flag,
  CornerDownRight,
  Repeat2,
  X,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  db,
  storage,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { Avatar } from './Avatar';
import { CustomVideoPlayer } from './CustomVideoPlayer';
import {
  EMPTY_REACTION_COUNTS,
  POST_BACKGROUNDS,
  REACTIONS,
  formatRelativeTime,
} from '../utils/formatters';
import type { CommentItem, Post, ReactionType, UserProfile } from '../types';

interface PostCardProps {
  post: Post;
  currentUser: User | null;
  currentUserProfile?: UserProfile | null;
  onOpenAuth: () => void;
  onViewProfile?: (userId: string) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

const REPORT_REASONS = [
  'Spam or misleading',
  'Harassment or hate speech',
  'Inappropriate or explicit media',
  'False information',
];

export function PostCard({
  post,
  currentUser,
  currentUserProfile,
  onOpenAuth,
  onViewProfile,
  onToast,
}: PostCardProps) {
  const [userReaction, setUserReaction] = useState<ReactionType | null>(null);
  const [reactionPending, setReactionPending] = useState(false);
  const [showReactionTray, setShowReactionTray] = useState(false);
  const trayTimeoutRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyingTo, setReplyingTo] = useState<CommentItem | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reposting, setReposting] = useState(false);

  const isOwner = Boolean(currentUser && currentUser.uid === post.userId);
  const isAdmin = Boolean(
    currentUser?.email &&
      currentUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
  const canDelete = isOwner || isAdmin;
  const isAuthorAdmin = Boolean(
    post.userEmail && post.userEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
  const isSaved = Boolean(currentUserProfile?.savedPosts?.includes(post.id));

  // Subscribe to current user's reaction on this post
  useEffect(() => {
    if (!db || !currentUser) {
      setUserReaction(null);
      return;
    }

    const reactionRef = doc(db, 'posts', post.id, 'reactions', currentUser.uid);
    const unsubReaction = onSnapshot(
      reactionRef,
      (snap) => {
        if (snap.exists()) {
          const t = snap.data().type as ReactionType;
          setUserReaction(t || 'like');
        } else {
          setUserReaction(null);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `posts/${post.id}/reactions/${currentUser.uid}`);
      }
    );

    return unsubReaction;
  }, [post.id, currentUser]);

  // Subscribe to comments when expanded
  useEffect(() => {
    if (!db || !showComments) return;

    setCommentsLoading(true);
    const commentsPath = `posts/${post.id}/comments`;
    const commentsQuery = query(
      collection(db, 'posts', post.id, 'comments'),
      orderBy('timestamp', 'asc'),
      limit(120)
    );

    const unsubscribe = onSnapshot(
      commentsQuery,
      (snapshot) => {
        const list: CommentItem[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            postId: post.id,
            parentId: data.parentId ?? null,
            text: String(data.text ?? ''),
            userId: String(data.userId ?? ''),
            userName: String(data.userName ?? 'User'),
            userPhoto: data.userPhoto ?? null,
            timestamp: data.timestamp ?? null,
          };
        });
        setComments(list);
        setCommentsLoading(false);
      },
      (error) => {
        setCommentsLoading(false);
        handleFirestoreError(error, OperationType.LIST, commentsPath);
      }
    );

    return unsubscribe;
  }, [post.id, showComments]);

  const sendNotification = async (
    type: 'reaction' | 'comment' | 'share',
    message: string
  ) => {
    if (!db || !currentUser || currentUser.uid === post.userId) return;
    try {
      await addDoc(collection(db, 'notifications'), {
        toUserId: post.userId,
        fromUserId: currentUser.uid,
        fromUserName:
          currentUserProfile?.displayName ||
          currentUser.displayName ||
          currentUser.email?.split('@')[0] ||
          'Someone',
        fromUserPhoto: currentUserProfile?.photoURL || currentUser.photoURL || null,
        type,
        postId: post.id,
        message,
        read: false,
        timestamp: serverTimestamp(),
      });
    } catch {
      // Non-blocking notification failure
    }
  };

  const handleReact = async (type: ReactionType) => {
    setShowReactionTray(false);
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    if (!db || reactionPending) return;

    setReactionPending(true);
    const postRef = doc(db, 'posts', post.id);
    const reactionRef = doc(db, 'posts', post.id, 'reactions', currentUser.uid);

    try {
      let addedOrChanged = false;
      await runTransaction(db, async (transaction) => {
        const reactionSnap = await transaction.get(reactionRef);
        const postSnap = await transaction.get(postRef);
        if (!postSnap.exists()) return;

        const postData = postSnap.data();
        const counts: Record<ReactionType, number> = {
          ...EMPTY_REACTION_COUNTS,
          ...(postData.reactionCounts ?? {}),
        };
        let total = Number(postData.likesCount ?? 0);

        if (reactionSnap.exists()) {
          const prevType = (reactionSnap.data().type as ReactionType) || 'like';
          if (prevType === type) {
            transaction.delete(reactionRef);
            counts[prevType] = Math.max(0, (counts[prevType] ?? 0) - 1);
            total = Math.max(0, total - 1);
          } else {
            transaction.set(reactionRef, {
              type,
              userId: currentUser.uid,
              timestamp: serverTimestamp(),
            });
            counts[prevType] = Math.max(0, (counts[prevType] ?? 0) - 1);
            counts[type] = (counts[type] ?? 0) + 1;
            addedOrChanged = true;
          }
        } else {
          transaction.set(reactionRef, {
            type,
            userId: currentUser.uid,
            timestamp: serverTimestamp(),
          });
          counts[type] = (counts[type] ?? 0) + 1;
          total += 1;
          addedOrChanged = true;
        }

        transaction.update(postRef, {
          likesCount: total,
          reactionCounts: counts,
        });
      });

      if (addedOrChanged) {
        const meta = REACTIONS.find((r) => r.type === type);
        await sendNotification('reaction', `reacted ${meta?.emoji ?? '👍'} to your post`);
      }
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `posts/${post.id}/reactions/${currentUser.uid}`
      );
      onToast('error', 'Could not update reaction.');
    } finally {
      setReactionPending(false);
    }
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    if (!db) return;

    const trimmed = commentText.trim();
    if (!trimmed) return;

    setSubmittingComment(true);
    const commentsPath = `posts/${post.id}/comments`;

    try {
      await addDoc(collection(db, 'posts', post.id, 'comments'), {
        text: trimmed.slice(0, 500),
        parentId: replyingTo?.id ?? null,
        userId: currentUser.uid,
        userName:
          currentUserProfile?.displayName ||
          currentUser.displayName ||
          currentUser.email?.split('@')[0] ||
          'User',
        userPhoto: currentUserProfile?.photoURL || currentUser.photoURL || null,
        timestamp: serverTimestamp(),
      });

      await updateDoc(doc(db, 'posts', post.id), {
        commentsCount: increment(1),
      }).catch(() => {});

      await sendNotification('comment', 'commented on your post');
      setCommentText('');
      setReplyingTo(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, commentsPath);
      onToast('error', 'Failed to post comment.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!db || !currentUser) return;
    const commentPath = `posts/${post.id}/comments/${commentId}`;
    try {
      await deleteDoc(doc(db, 'posts', post.id, 'comments', commentId));
      await updateDoc(doc(db, 'posts', post.id), {
        commentsCount: increment(-1),
      }).catch(() => {});
      onToast('info', 'Comment removed.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, commentPath);
      onToast('error', 'Could not delete comment.');
    }
  };

  const handleDeletePost = async () => {
    if (!db || !canDelete || deletingPost) return;
    setDeletingPost(true);
    const postPath = `posts/${post.id}`;

    try {
      await deleteDoc(doc(db, 'posts', post.id));

      if (post.storagePaths?.length && storage) {
        await Promise.all(
          post.storagePaths.map((p) => deleteObject(ref(storage!, p)).catch(() => {}))
        );
      }

      onToast('success', isAdmin && !isOwner ? 'Post removed by admin.' : 'Post deleted.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, postPath);
      onToast('error', 'Could not delete post.');
      setDeletingPost(false);
      setConfirmDelete(false);
    }
  };

  const handleToggleSave = async () => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    if (!db) return;

    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        savedPosts: isSaved ? arrayRemove(post.id) : arrayUnion(post.id),
      });
      onToast('success', isSaved ? 'Removed from Saved posts.' : 'Post saved for later.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
      onToast('error', 'Could not update saved posts.');
    }
  };

  const handleRepost = async () => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    if (!db || reposting) return;

    setReposting(true);
    try {
      await addDoc(collection(db, 'posts'), {
        text: '',
        mediaURL: null,
        mediaURLs: [],
        mediaType: 'none',
        storagePaths: [],
        privacy: currentUserProfile?.privacy?.defaultPostAudience ?? 'public',
        feeling: null,
        bgColor: null,
        sharedFrom: {
          postId: post.id,
          userName: post.userName,
          text: post.text,
          mediaURL: post.mediaURLs?.[0] || post.mediaURL || null,
          mediaType: post.mediaType,
        },
        userId: currentUser.uid,
        userName:
          currentUserProfile?.displayName ||
          currentUser.displayName ||
          currentUser.email?.split('@')[0] ||
          'Creator',
        userPhoto: currentUserProfile?.photoURL || currentUser.photoURL || null,
        userEmail: currentUser.email || null,
        timestamp: serverTimestamp(),
        likesCount: 0,
        reactionCounts: { ...EMPTY_REACTION_COUNTS },
        commentsCount: 0,
      });
      await sendNotification('share', 'shared your post');
      onToast('success', 'Shared to your timeline!');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'posts');
      onToast('error', 'Could not repost.');
    } finally {
      setReposting(false);
    }
  };

  const handleCopyLink = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#post-${post.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      onToast('success', 'Post link copied.');
    } catch {
      onToast('info', 'Ready to share.');
    }
  };

  const handleReportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    if (!db) return;

    setSubmittingReport(true);
    try {
      await addDoc(collection(db, 'reports'), {
        postId: post.id,
        postAuthorId: post.userId,
        postAuthorName: post.userName,
        postPreview: post.text?.slice(0, 140) || `[${post.mediaType} post]`,
        reportedBy: currentUser.uid,
        reporterName:
          currentUserProfile?.displayName ||
          currentUser.displayName ||
          currentUser.email?.split('@')[0] ||
          'User',
        reason: reportReason,
        status: 'pending',
        timestamp: serverTimestamp(),
      });
      setReportOpen(false);
      onToast('success', 'Report submitted to moderators.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
      onToast('error', 'Could not submit report.');
    } finally {
      setSubmittingReport(false);
    }
  };

  const mediaImages =
    post.mediaType === 'image'
      ? post.mediaURLs?.length
        ? post.mediaURLs
        : post.mediaURL
        ? [post.mediaURL]
        : []
      : [];

  const activeReactionMeta = userReaction
    ? REACTIONS.find((r) => r.type === userReaction)
    : null;

  const topReactionEmojis = REACTIONS.filter(
    (r) => (post.reactionCounts?.[r.type] ?? 0) > 0
  )
    .sort((a, b) => (post.reactionCounts?.[b.type] ?? 0) - (post.reactionCounts?.[a.type] ?? 0))
    .slice(0, 3);

  const bgPreset = post.bgColor
    ? POST_BACKGROUNDS.find((b) => b.id === post.bgColor)
    : null;

  const topLevelComments = comments.filter((c) => !c.parentId);
  const repliesByParent = comments.reduce<Record<string, CommentItem[]>>((acc, c) => {
    if (c.parentId) {
      acc[c.parentId] = acc[c.parentId] || [];
      acc[c.parentId].push(c);
    }
    return acc;
  }, {});

  const commentDisplayCount = showComments
    ? Math.max(comments.length, post.commentsCount ?? 0)
    : post.commentsCount ?? 0;

  return (
    <article
      id={`post-${post.id}`}
      className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 transition-colors"
    >
      {/* Header */}
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onViewProfile?.(post.userId)}
            className="shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <Avatar src={post.userPhoto} name={post.userName} size="md" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onViewProfile?.(post.userId)}
                className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 hover:underline truncate text-left"
              >
                {post.userName}
              </button>
              {isAuthorAdmin && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400">
                  <span aria-hidden="true">·</span>
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Admin</span>
                </span>
              )}
              {post.feeling && (
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  is {post.feeling.toLowerCase()}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              <time>{formatRelativeTime(post.timestamp)}</time>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1" title={`Audience: ${post.privacy}`}>
                {post.privacy === 'public' && <Globe className="w-3 h-3" />}
                {post.privacy === 'friends' && <Users className="w-3 h-3" />}
                {post.privacy === 'only_me' && <Lock className="w-3 h-3" />}
                <span className="capitalize">
                  {post.privacy === 'only_me' ? 'Only me' : post.privacy}
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Post Controls (Save, Report, Delete) */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleSave}
            aria-label={isSaved ? 'Unsave post' : 'Save post'}
            title={isSaved ? 'Saved' : 'Save post'}
            className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl transition-colors ${
              isSaved
                ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40'
                : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
          </button>

          {!isOwner && currentUser && (
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              aria-label="Report post"
              title="Report post"
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <Flag className="w-4 h-4" />
            </button>
          )}

          {canDelete && (
            !confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label={isAdmin && !isOwner ? 'Moderation: delete post' : 'Delete post'}
                className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={deletingPost}
                  className="min-h-[34px] px-2 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeletePost}
                  disabled={deletingPost}
                  className="min-h-[34px] px-2.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center gap-1"
                >
                  {deletingPost && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>Delete</span>
                </button>
              </div>
            )
          )}
        </div>
      </header>

      {/* Caption or Styled Background Text */}
      {post.text && (
        bgPreset && bgPreset.id !== 'none' ? (
          <div className={`mt-3.5 rounded-2xl p-7 min-h-[180px] flex items-center justify-center text-center ${bgPreset.className}`}>
            <p className="font-display text-xl sm:text-2xl font-bold leading-snug whitespace-pre-wrap break-words">
              {post.text}
            </p>
          </div>
        ) : (
          <p className="mt-3.5 text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap break-words">
            {post.text}
          </p>
        )
      )}

      {/* Shared / Reposted Snapshot */}
      {post.sharedFrom && (
        <div className="mt-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-3.5 bg-zinc-50 dark:bg-zinc-950/60 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            <Repeat2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Reposted from {post.sharedFrom.userName}</span>
          </div>
          {post.sharedFrom.text && (
            <p className="text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap break-words">
              {post.sharedFrom.text}
            </p>
          )}
          {post.sharedFrom.mediaURL && post.sharedFrom.mediaType === 'image' && (
            <img
              src={post.sharedFrom.mediaURL}
              alt="Shared media"
              referrerPolicy="no-referrer"
              className="w-full max-h-72 object-cover rounded-xl"
            />
          )}
        </div>
      )}

      {/* Multi-Image Grid */}
      {mediaImages.length > 0 && (
        <div
          className={`mt-3.5 grid gap-1.5 rounded-2xl overflow-hidden ${
            mediaImages.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
          }`}
        >
          {mediaImages.slice(0, 4).map((url, idx) => {
            const extraCount = mediaImages.length - 4;
            const isBroken = brokenImages[url];
            return (
              <div
                key={`${url}-${idx}`}
                className={`relative bg-zinc-100 dark:bg-zinc-950 overflow-hidden ${
                  mediaImages.length === 3 && idx === 0 ? 'col-span-2' : ''
                }`}
              >
                {isBroken ? (
                  <div className="w-full aspect-[4/3] flex flex-col items-center justify-center gap-2 text-zinc-400 p-6">
                    <ImageOff className="w-6 h-6" />
                    <span className="text-xs">Image unavailable</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLightboxUrl(url)}
                    className="w-full block text-left cursor-zoom-in"
                  >
                    <img
                      src={url}
                      alt={post.text || `Photo ${idx + 1} by ${post.userName}`}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={() => setBrokenImages((p) => ({ ...p, [url]: true }))}
                      className={`w-full object-cover block ${
                        mediaImages.length === 1 ? 'max-h-[520px]' : 'h-52 sm:h-60'
                      }`}
                    />
                  </button>
                )}

                {idx === 3 && extraCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setLightboxUrl(url)}
                    className="absolute inset-0 bg-black/55 flex items-center justify-center text-white font-display text-2xl font-bold"
                  >
                    +{extraCount}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Video Player */}
      {post.mediaURL && post.mediaType === 'video' && (
        <div className="mt-3.5">
          <CustomVideoPlayer src={post.mediaURL} caption={post.text} />
        </div>
      )}

      {/* Reaction & Comment Summary Line */}
      {(post.likesCount > 0 || commentDisplayCount > 0) && (
        <div className="mt-3 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center gap-1.5">
            {topReactionEmojis.length > 0 ? (
              <span className="inline-flex items-center -space-x-1">
                {topReactionEmojis.map((r) => (
                  <span key={r.type} aria-hidden="true" className="text-sm">
                    {r.emoji}
                  </span>
                ))}
              </span>
            ) : post.likesCount > 0 ? (
              <span aria-hidden="true" className="text-sm">👍</span>
            ) : null}
            {post.likesCount > 0 && (
              <span className="font-mono tabular-nums">{post.likesCount}</span>
            )}
          </div>

          {commentDisplayCount > 0 && (
            <button
              type="button"
              onClick={() => setShowComments((p) => !p)}
              className="hover:underline font-mono tabular-nums"
            >
              {commentDisplayCount} {commentDisplayCount === 1 ? 'comment' : 'comments'}
            </button>
          )}
        </div>
      )}

      {/* Action Bar */}
      <div className="mt-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 grid grid-cols-3 gap-1 relative">
        {/* Reaction Button with Hover / Long-Press Tray */}
        <div
          className="relative"
          onMouseEnter={() => {
            if (trayTimeoutRef.current) window.clearTimeout(trayTimeoutRef.current);
            setShowReactionTray(true);
          }}
          onMouseLeave={() => {
            trayTimeoutRef.current = window.setTimeout(() => setShowReactionTray(false), 220);
          }}
        >
          {showReactionTray && (
            <div
              role="toolbar"
              aria-label="Choose a reaction"
              className="absolute bottom-full left-0 mb-2 z-20 flex items-center gap-1 px-2 py-1.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-xl"
            >
              {REACTIONS.map((r) => (
                <button
                  key={r.type}
                  type="button"
                  onClick={() => handleReact(r.type)}
                  title={r.label}
                  aria-label={r.label}
                  className="w-9 h-9 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:scale-125 transition-transform flex items-center justify-center text-xl"
                >
                  {r.emoji}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            disabled={reactionPending}
            onClick={() => handleReact(userReaction ?? 'like')}
            onTouchStart={() => {
              longPressTimerRef.current = window.setTimeout(() => {
                setShowReactionTray(true);
              }, 380);
            }}
            onTouchEnd={() => {
              if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
            }}
            className={`w-full min-h-[44px] px-2 rounded-xl inline-flex items-center justify-center gap-2 text-sm font-medium transition-colors ${
              activeReactionMeta
                ? `${activeReactionMeta.colorClass} bg-zinc-100/80 dark:bg-zinc-800/70 font-semibold`
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            {activeReactionMeta ? (
              <span className="text-base leading-none">{activeReactionMeta.emoji}</span>
            ) : (
              <ThumbsUp className="w-[18px] h-[18px]" />
            )}
            <span>{activeReactionMeta ? activeReactionMeta.label : 'Like'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowComments((prev) => !prev)}
          aria-expanded={showComments}
          className={`min-h-[44px] px-2 rounded-xl inline-flex items-center justify-center gap-2 text-sm font-medium transition-colors ${
            showComments
              ? 'text-zinc-900 dark:text-zinc-100 bg-zinc-100 dark:bg-zinc-800'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <MessageCircle className="w-[18px] h-[18px]" />
          <span>Comment</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleRepost}
            disabled={reposting}
            title="Repost to your timeline"
            className="flex-1 min-h-[44px] px-2 rounded-xl inline-flex items-center justify-center gap-1.5 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <Repeat2 className="w-[18px] h-[18px]" />
            <span className="hidden sm:inline">Repost</span>
          </button>
          <button
            type="button"
            onClick={handleCopyLink}
            aria-label="Copy link"
            title="Copy link"
            className="min-w-[40px] min-h-[44px] rounded-xl inline-flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Nested Comments Section */}
      {showComments && (
        <div className="mt-3 pt-3.5 border-t border-zinc-100 dark:border-zinc-800/80 space-y-3.5">
          {commentsLoading ? (
            <div className="space-y-2.5 animate-pulse py-1">
              <div className="h-3 w-40 rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-3 w-56 rounded bg-zinc-100 dark:bg-zinc-800/70" />
            </div>
          ) : topLevelComments.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 py-1">
              No comments yet. Start the conversation below.
            </p>
          ) : (
            <ul className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {topLevelComments.map((comment) => {
                const canDeleteComment =
                  Boolean(currentUser && currentUser.uid === comment.userId) || isAdmin;
                const childReplies = repliesByParent[comment.id] ?? [];

                return (
                  <li key={comment.id} className="space-y-2">
                    <div className="flex items-start gap-2.5">
                      <Avatar
                        src={comment.userPhoto}
                        name={comment.userName}
                        size="sm"
                        className="mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/70 dark:border-zinc-800/80 px-3.5 py-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0 text-xs">
                              <button
                                type="button"
                                onClick={() => onViewProfile?.(comment.userId)}
                                className="font-semibold text-zinc-900 dark:text-zinc-100 hover:underline truncate"
                              >
                                {comment.userName}
                              </button>
                              <span aria-hidden="true" className="text-zinc-400">
                                ·
                              </span>
                              <span className="text-zinc-500 dark:text-zinc-400 shrink-0">
                                {formatRelativeTime(comment.timestamp)}
                              </span>
                            </div>
                            {canDeleteComment && (
                              <button
                                type="button"
                                onClick={() => handleDeleteComment(comment.id)}
                                aria-label="Delete comment"
                                className="text-zinc-400 hover:text-rose-600 p-1 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <p className="text-sm text-zinc-700 dark:text-zinc-300 mt-1 break-words leading-snug">
                            {comment.text}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 mt-1 px-2">
                          <button
                            type="button"
                            onClick={() => setReplyingTo(comment)}
                            className="text-xs font-medium text-zinc-500 hover:text-blue-600 dark:hover:text-blue-400"
                          >
                            Reply
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Nested Replies */}
                    {childReplies.length > 0 && (
                      <ul className="pl-9 space-y-2">
                        {childReplies.map((reply) => {
                          const canDeleteReply =
                            Boolean(currentUser && currentUser.uid === reply.userId) || isAdmin;
                          return (
                            <li key={reply.id} className="flex items-start gap-2">
                              <CornerDownRight className="w-3.5 h-3.5 text-zinc-400 mt-2.5 shrink-0" />
                              <Avatar src={reply.userPhoto} name={reply.userName} size="sm" />
                              <div className="flex-1 min-w-0 rounded-2xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/70 dark:border-zinc-800/80 px-3 py-2">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                    {reply.userName}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-zinc-500 shrink-0">
                                      {formatRelativeTime(reply.timestamp)}
                                    </span>
                                    {canDeleteReply && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteComment(reply.id)}
                                        aria-label="Delete reply"
                                        className="text-zinc-400 hover:text-rose-600 p-0.5"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 mt-0.5 break-words">
                                  {reply.text}
                                </p>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* Reply indicator */}
          {replyingTo && (
            <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-xs text-blue-700 dark:text-blue-300">
              <span>Replying to {replyingTo.userName}</span>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="hover:underline font-semibold"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Add Comment Form */}
          <form onSubmit={handleAddComment} className="flex items-center gap-2 pt-1">
            {currentUser ? (
              <>
                <Avatar
                  src={currentUserProfile?.photoURL || currentUser.photoURL}
                  name={currentUserProfile?.displayName || currentUser.displayName || currentUser.email}
                  size="sm"
                />
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  maxLength={500}
                  placeholder={
                    replyingTo ? `Reply to ${replyingTo.userName}...` : 'Write a comment...'
                  }
                  disabled={submittingComment}
                  className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="submit"
                  disabled={!commentText.trim() || submittingComment}
                  aria-label="Send comment"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center transition-colors disabled:opacity-40 shrink-0"
                >
                  {submittingComment ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
              >
                Sign in to leave a comment
              </button>
            )}
          </form>
        </div>
      )}

      {/* Lightbox Modal */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close image preview"
            className="absolute top-4 right-4 w-11 h-11 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Full size preview"
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] object-contain rounded-2xl"
          />
        </div>
      )}

      {/* Report Modal */}
      {reportOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Report post"
        >
          <form
            onSubmit={handleReportSubmit}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Report Post</h3>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Select a reason for reporting {post.userName}&apos;s post to moderators:
            </p>
            <div className="space-y-2">
              {REPORT_REASONS.map((r) => (
                <label
                  key={r}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                >
                  <input
                    type="radio"
                    name={`report-${post.id}`}
                    checked={reportReason === r}
                    onChange={() => setReportReason(r)}
                    className="accent-blue-600"
                  />
                  <span>{r}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="min-h-[40px] px-4 rounded-xl text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                {submittingReport && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Submit Report</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
}
