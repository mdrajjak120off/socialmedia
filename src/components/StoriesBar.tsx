import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Plus,
  X,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Loader2,
  ImagePlus,
  Video,
  Type,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  db,
  isFirebaseConfigured,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { uploadMediaFile } from '../utils/mediaUpload';
import { formatRelativeTime } from '../utils/formatters';
import { Avatar } from './Avatar';
import type { Story } from '../types';

interface StoriesBarProps {
  stories: Story[];
  currentUser: User | null;
  onOpenAuth: () => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
  onViewProfile: (userId: string) => void;
}

const STORY_TEXT_COLORS = [
  { id: 'white', value: '#FFFFFF', label: 'White' },
  { id: 'amber', value: '#FACC15', label: 'Gold' },
  { id: 'sky', value: '#38BDF8', label: 'Sky' },
  { id: 'rose', value: '#FB7185', label: 'Rose' },
];

export function StoriesBar({
  stories,
  currentUser,
  onOpenAuth,
  onToast,
  onViewProfile,
}: StoriesBarProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [textColor, setTextColor] = useState('#FFFFFF');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Only show stories created within the last 24 hours
  const activeStories = stories.filter((s) => s.expiresAt > Date.now());

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Auto-advance image story every 6 seconds while viewer is open
  useEffect(() => {
    if (viewerIndex === null) return;
    const active = activeStories[viewerIndex];
    if (!active) {
      setViewerIndex(null);
      return;
    }
    if (active.mediaType === 'video') return;

    const timer = window.setTimeout(() => {
      if (viewerIndex + 1 < activeStories.length) {
        setViewerIndex(viewerIndex + 1);
      } else {
        setViewerIndex(null);
      }
    }, 6000);

    return () => window.clearTimeout(timer);
  }, [viewerIndex, activeStories.length]);

  const handleOpenCreate = () => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    setCreateOpen(true);
  };

  const resetCreateModal = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setCaption('');
    setProgress(0);
    setCreateOpen(false);
  };

  const handleFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isImage && !isVideo) {
      onToast('error', 'Please choose an image or short video file for your story.');
      return;
    }
    if (file.size > 35 * 1024 * 1024) {
      onToast('error', 'Story media must be under 35 MB.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setMediaType(isVideo ? 'video' : 'image');
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handlePublishStory = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser || !db || !isFirebaseConfigured) return;
    if (!selectedFile) {
      onToast('info', 'Select a photo or short video for your story.');
      return;
    }

    setUploading(true);
    setProgress(0);
    try {
      const safeName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `stories/${currentUser.uid}/${Date.now()}_${safeName}`;
      const uploadRes = await uploadMediaFile(selectedFile, storagePath, setProgress);

      const storiesPath = 'stories';
      try {
        await addDoc(collection(db, storiesPath), {
          userId: currentUser.uid,
          userName: currentUser.displayName || currentUser.email?.split('@')[0] || 'Creator',
          userPhoto: currentUser.photoURL || null,
          mediaURL: uploadRes.url,
          mediaType,
          caption: caption.trim().slice(0, 140),
          textColor,
          timestamp: serverTimestamp(),
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        });
      } catch (err) {
        throw handleFirestoreError(err, OperationType.CREATE, storiesPath);
      }

      onToast('success', 'Story added for 24 hours!');
      resetCreateModal();
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Could not publish story.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteStory = async (story: Story) => {
    if (!db || !currentUser) return;
    const isAdmin =
      currentUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
    if (story.userId !== currentUser.uid && !isAdmin) return;

    try {
      await deleteDoc(doc(db, 'stories', story.id));
      onToast('info', 'Story removed.');
      setViewerIndex(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `stories/${story.id}`);
      onToast('error', 'Could not delete story.');
    }
  };

  const activeStory = viewerIndex !== null ? activeStories[viewerIndex] : null;
  const canDeleteActiveStory = Boolean(
    activeStory &&
      currentUser &&
      (activeStory.userId === currentUser.uid ||
        currentUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase())
  );

  return (
    <>
      <section
        aria-label="Stories"
        className="flex items-stretch gap-2.5 overflow-x-auto pb-1 scrollbar-none"
      >
        {/* Create Story Card */}
        <button
          type="button"
          onClick={handleOpenCreate}
          className="relative w-28 sm:w-32 h-44 sm:h-48 rounded-2xl overflow-hidden shrink-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-col text-left group hover:border-blue-500/60 transition-colors"
        >
          <div className="h-[68%] w-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden relative">
            {currentUser?.photoURL ? (
              <img
                src={currentUser.photoURL}
                alt="Create story"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-blue-600/20 to-indigo-600/20 flex items-center justify-center">
                <Avatar
                  src={currentUser?.photoURL}
                  name={currentUser?.displayName || currentUser?.email || 'You'}
                  size="lg"
                />
              </div>
            )}
          </div>
          <div className="flex-1 w-full bg-white dark:bg-zinc-900 flex flex-col items-center justify-end pb-3 px-2 relative">
            <span className="w-9 h-9 rounded-full bg-blue-600 text-white border-4 border-white dark:border-zinc-900 flex items-center justify-center -mt-7 shadow-xs">
              <Plus className="w-5 h-5" />
            </span>
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 mt-1 text-center leading-tight">
              Create Story
            </span>
          </div>
        </button>

        {/* Active 24h Stories */}
        {activeStories.map((story, idx) => (
          <button
            key={story.id}
            type="button"
            onClick={() => setViewerIndex(idx)}
            className="relative w-28 sm:w-32 h-44 sm:h-48 rounded-2xl overflow-hidden shrink-0 bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-left group"
          >
            {story.mediaType === 'video' ? (
              <video
                src={story.mediaURL}
                muted
                playsInline
                preload="metadata"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            ) : (
              <img
                src={story.mediaURL}
                alt={`${story.userName}'s story`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/30" />

            <div className="absolute top-2.5 left-2.5 ring-2 ring-blue-500 rounded-full">
              <Avatar src={story.userPhoto} name={story.userName} size="sm" />
            </div>

            {story.caption && (
              <p
                className="absolute inset-x-2.5 bottom-8 text-[11px] font-semibold line-clamp-2 drop-shadow-sm"
                style={{ color: story.textColor || '#FFFFFF' }}
              >
                {story.caption}
              </p>
            )}

            <span className="absolute inset-x-2.5 bottom-2.5 text-xs font-semibold text-white truncate">
              {story.userName}
            </span>
          </button>
        ))}
      </section>

      {/* Create Story Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Create story"
        >
          <form
            onSubmit={handlePublishStory}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100">
                  Add to Your Story
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Visible to friends and followers for 24 hours.
                </p>
              </div>
              <button
                type="button"
                onClick={resetCreateModal}
                aria-label="Close create story"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              onChange={handleFilePick}
              className="hidden"
            />

            {previewUrl ? (
              <div className="relative rounded-2xl overflow-hidden bg-black aspect-[9/14] max-h-[340px] mx-auto border border-zinc-200 dark:border-zinc-800">
                {mediaType === 'video' ? (
                  <video
                    src={previewUrl}
                    controls
                    playsInline
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <img
                    src={previewUrl}
                    alt="Story preview"
                    className="w-full h-full object-cover"
                  />
                )}
                {caption && (
                  <div className="absolute inset-x-4 bottom-10 text-center pointer-events-none">
                    <span
                      className="inline-block px-3 py-1.5 rounded-xl bg-black/45 backdrop-blur-xs text-sm font-semibold"
                      style={{ color: textColor }}
                    >
                      {caption}
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute top-3 right-3 px-3 py-1.5 rounded-xl bg-black/70 text-white text-xs font-medium hover:bg-black"
                >
                  Change Media
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-52 rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-blue-500 dark:hover:border-blue-500 flex flex-col items-center justify-center gap-3 text-zinc-500 dark:text-zinc-400 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <ImagePlus className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                  <Video className="w-6 h-6 text-rose-500" />
                </div>
                <div className="text-center px-4">
                  <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                    Choose a photo or short video
                  </p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Auto-expires after 24 hours
                  </p>
                </div>
              </button>
            )}

            {/* Text Overlay */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="story-caption"
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5"
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>Text Overlay (optional)</span>
                </label>
                <div className="flex items-center gap-1.5">
                  {STORY_TEXT_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setTextColor(c.value)}
                      aria-label={`Text color ${c.label}`}
                      className={`w-5 h-5 rounded-full border ${
                        textColor === c.value
                          ? 'ring-2 ring-blue-600 ring-offset-1 dark:ring-offset-zinc-900'
                          : 'border-zinc-300 dark:border-zinc-700'
                      }`}
                      style={{ backgroundColor: c.value }}
                    />
                  ))}
                </div>
              </div>
              <input
                id="story-caption"
                type="text"
                maxLength={140}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Add text on top of your story..."
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {uploading && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-medium">
                  <span>Uploading story...</span>
                  <span className="font-mono tabular-nums">{progress}%</span>
                </div>
                <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-[width] duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={resetCreateModal}
                disabled={uploading}
                className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!selectedFile || uploading}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-40"
              >
                {uploading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Share Story</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full-Screen Story Viewer */}
      {activeStory && viewerIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-2 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Story viewer"
        >
          <div className="relative w-full max-w-md h-[88vh] max-h-[780px] rounded-3xl overflow-hidden bg-zinc-950 border border-zinc-800 flex flex-col">
            {/* Story Progress Segments */}
            <div className="absolute top-3 inset-x-3 z-20 flex gap-1">
              {activeStories.map((s, idx) => (
                <div
                  key={s.id}
                  className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden"
                >
                  <div
                    className={`h-full bg-white ${
                      idx < viewerIndex
                        ? 'w-full'
                        : idx === viewerIndex
                        ? 'w-full opacity-90'
                        : 'w-0'
                    }`}
                  />
                </div>
              ))}
            </div>

            {/* Header */}
            <div className="absolute top-6 inset-x-3 z-20 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setViewerIndex(null);
                  onViewProfile(activeStory.userId);
                }}
                className="flex items-center gap-2.5 text-left"
              >
                <Avatar src={activeStory.userPhoto} name={activeStory.userName} size="sm" />
                <div>
                  <p className="text-sm font-semibold text-white leading-tight">
                    {activeStory.userName}
                  </p>
                  <p className="text-[11px] text-white/75">
                    {formatRelativeTime(activeStory.timestamp)}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1">
                {canDeleteActiveStory && (
                  <button
                    type="button"
                    onClick={() => handleDeleteStory(activeStory)}
                    aria-label="Delete story"
                    className="min-w-[40px] min-h-[40px] rounded-full bg-black/40 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewerIndex(null)}
                  aria-label="Close story viewer"
                  className="min-w-[40px] min-h-[40px] rounded-full bg-black/40 hover:bg-black/70 text-white flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Story Media */}
            <div className="flex-1 w-full h-full flex items-center justify-center bg-black relative">
              {activeStory.mediaType === 'video' ? (
                <video
                  src={activeStory.mediaURL}
                  autoPlay
                  controls
                  playsInline
                  className="w-full h-full object-contain"
                />
              ) : (
                <img
                  src={activeStory.mediaURL}
                  alt={activeStory.caption || activeStory.userName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              )}

              {activeStory.caption && (
                <div className="absolute inset-x-5 bottom-12 text-center pointer-events-none">
                  <p
                    className="inline-block px-4 py-2 rounded-2xl bg-black/55 backdrop-blur-xs text-sm font-semibold"
                    style={{ color: activeStory.textColor || '#FFFFFF' }}
                  >
                    {activeStory.caption}
                  </p>
                </div>
              )}
            </div>

            {/* Prev / Next Controls */}
            {viewerIndex > 0 && (
              <button
                type="button"
                onClick={() => setViewerIndex(viewerIndex - 1)}
                aria-label="Previous story"
                className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/45 hover:bg-black/75 text-white flex items-center justify-center"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {viewerIndex + 1 < activeStories.length && (
              <button
                type="button"
                onClick={() => setViewerIndex(viewerIndex + 1)}
                aria-label="Next story"
                className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/45 hover:bg-black/75 text-white flex items-center justify-center"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
