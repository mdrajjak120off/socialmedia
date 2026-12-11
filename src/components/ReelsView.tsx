import { useRef, useState } from 'react';
import { type User } from 'firebase/auth';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import {
  Film,
  Heart,
  Volume2,
  VolumeX,
  Play,
  Pause,
  MessageCircle,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { EMPTY_REACTION_COUNTS, formatRelativeTime } from '../utils/formatters';
import { Avatar } from './Avatar';
import type { Post, ReactionType } from '../types';

interface ReelsViewProps {
  posts: Post[];
  currentUser: User | null;
  onOpenAuth: () => void;
  onViewProfile: (userId: string) => void;
  onSelectPostComments: (postId: string) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ReelsView({
  posts,
  currentUser,
  onOpenAuth,
  onViewProfile,
  onSelectPostComments,
  onToast,
}: ReelsViewProps) {
  const videoPosts = posts.filter((p) => p.mediaType === 'video' && p.mediaURL);
  const [muted, setMuted] = useState(false);

  if (videoPosts.length === 0) {
    return (
      <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-10 text-center">
        <Film className="w-8 h-8 mx-auto text-zinc-400 mb-3" />
        <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100">
          No Reels or Videos yet
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-sm mx-auto">
          Upload a short video post from the Home feed to see it play in the vertical Watch &amp; Reels stream.
        </p>
      </div>
    );
  }

  return (
    <section
      aria-label="Watch and Reels video feed"
      className="h-[calc(100vh-8.5rem)] lg:h-[calc(100vh-6rem)] overflow-y-auto snap-y snap-mandatory space-y-4 pr-0.5 rounded-3xl"
    >
      {videoPosts.map((post) => (
        <ReelCard
          key={post.id}
          post={post}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          currentUser={currentUser}
          onOpenAuth={onOpenAuth}
          onViewProfile={onViewProfile}
          onSelectPostComments={onSelectPostComments}
          onToast={onToast}
        />
      ))}
    </section>
  );
}

interface ReelCardProps {
  post: Post;
  muted: boolean;
  onToggleMute: () => void;
  currentUser: User | null;
  onOpenAuth: () => void;
  onViewProfile: (userId: string) => void;
  onSelectPostComments: (postId: string) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

function ReelCard({
  post,
  muted,
  onToggleMute,
  currentUser,
  onOpenAuth,
  onViewProfile,
  onSelectPostComments,
  onToast,
}: ReelCardProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused || v.ended) {
      v.play().catch(() => {});
      setPlaying(true);
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  const handleQuickLove = async () => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    if (!db) return;

    const postRef = doc(db, 'posts', post.id);
    const reactionRef = doc(db, 'posts', post.id, 'reactions', currentUser.uid);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(reactionRef);
        const postSnap = await tx.get(postRef);
        if (!postSnap.exists()) return;
        const data = postSnap.data();
        const counts: Record<ReactionType, number> = {
          ...EMPTY_REACTION_COUNTS,
          ...(data.reactionCounts ?? {}),
        };
        let total = Number(data.likesCount ?? 0);

        if (snap.exists()) {
          const prev = (snap.data().type as ReactionType) || 'like';
          tx.delete(reactionRef);
          counts[prev] = Math.max(0, (counts[prev] ?? 0) - 1);
          total = Math.max(0, total - 1);
        } else {
          tx.set(reactionRef, {
            type: 'love',
            userId: currentUser.uid,
            timestamp: serverTimestamp(),
          });
          counts.love = (counts.love ?? 0) + 1;
          total += 1;
        }
        tx.update(postRef, { likesCount: total, reactionCounts: counts });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/reactions/${currentUser.uid}`);
      onToast('error', 'Could not update reaction.');
    }
  };

  return (
    <div className="snap-start relative h-full min-h-[460px] w-full rounded-3xl overflow-hidden bg-black border border-zinc-200/60 dark:border-zinc-800 flex items-center justify-center">
      <video
        ref={videoRef}
        src={post.mediaURL ?? undefined}
        muted={muted}
        loop
        playsInline
        preload="metadata"
        onClick={togglePlay}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="w-full h-full object-contain cursor-pointer"
      />

      {!playing && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play reel"
          className="absolute inset-0 flex items-center justify-center bg-black/20"
        >
          <span className="w-16 h-16 rounded-full bg-white/95 text-zinc-950 flex items-center justify-center shadow-xl">
            <Play className="w-7 h-7 fill-current ml-0.5" />
          </span>
        </button>
      )}

      {/* Top Mute Control */}
      <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause' : 'Play'}
          className="min-w-[44px] min-h-[44px] rounded-full bg-black/55 text-white flex items-center justify-center backdrop-blur-xs hover:bg-black/75"
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute reel' : 'Mute reel'}
          className="min-w-[44px] min-h-[44px] rounded-full bg-black/55 text-white flex items-center justify-center backdrop-blur-xs hover:bg-black/75"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Right Action Rail */}
      <div className="absolute right-3 bottom-20 z-10 flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={handleQuickLove}
          aria-label="React to reel"
          className="flex flex-col items-center gap-1 text-white"
        >
          <span className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-xs flex items-center justify-center hover:bg-rose-600 transition-colors">
            <Heart className="w-5 h-5" />
          </span>
          <span className="font-mono text-xs tabular-nums drop-shadow">{post.likesCount}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectPostComments(post.id)}
          aria-label="View comments"
          className="flex flex-col items-center gap-1 text-white"
        >
          <span className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-xs flex items-center justify-center hover:bg-blue-600 transition-colors">
            <MessageCircle className="w-5 h-5" />
          </span>
          <span className="font-mono text-xs tabular-nums drop-shadow">{post.commentsCount}</span>
        </button>
      </div>

      {/* Bottom Author Overlay Scrim */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 pt-12 text-white pointer-events-none">
        <div className="pointer-events-auto max-w-[82%]">
          <button
            type="button"
            onClick={() => onViewProfile(post.userId)}
            className="flex items-center gap-2.5 text-left"
          >
            <Avatar src={post.userPhoto} name={post.userName} size="sm" />
            <div>
              <p className="text-sm font-semibold leading-tight">{post.userName}</p>
              <p className="text-[11px] text-white/75">{formatRelativeTime(post.timestamp)}</p>
            </div>
          </button>
          {post.text && (
            <p className="mt-2 text-sm text-white/95 line-clamp-2">{post.text}</p>
          )}
        </div>
      </div>
    </div>
  );
}
