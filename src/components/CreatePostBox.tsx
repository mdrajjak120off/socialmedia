import { useRef, useState, useEffect, type ChangeEvent, type FormEvent } from 'react';
import { type User } from 'firebase/auth';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  ImagePlus,
  Video,
  X,
  Send,
  Loader2,
  LogIn,
  Globe,
  Users,
  Lock,
  Smile,
  Palette,
} from 'lucide-react';
import { db, isFirebaseConfigured, handleFirestoreError, OperationType } from '../firebase';
import { uploadMediaFile } from '../utils/mediaUpload';
import { EMPTY_REACTION_COUNTS, FEELINGS_LIST, POST_BACKGROUNDS } from '../utils/formatters';
import { Avatar } from './Avatar';
import type { MediaType, PostPrivacy, UserProfile } from '../types';

interface CreatePostBoxProps {
  user: User | null;
  userProfile?: UserProfile | null;
  onOpenAuth: () => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
  onPublished?: () => void;
  autoFocus?: boolean;
}

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_VIDEO_BYTES = 60 * 1024 * 1024;
const MAX_IMAGES_COUNT = 6;
const MAX_CAPTION_LENGTH = 1000;

interface SelectedMediaItem {
  file: File;
  previewUrl: string;
}

export function CreatePostBox({
  user,
  userProfile,
  onOpenAuth,
  onToast,
  onPublished,
  autoFocus = false,
}: CreatePostBoxProps) {
  const [caption, setCaption] = useState('');
  const [mediaType, setMediaType] = useState<MediaType>('none');
  const [selectedItems, setSelectedItems] = useState<SelectedMediaItem[]>([]);
  const [privacy, setPrivacy] = useState<PostPrivacy>(
    userProfile?.privacy?.defaultPostAudience ?? 'public'
  );
  const [feeling, setFeeling] = useState<string>('');
  const [showFeelingPicker, setShowFeelingPicker] = useState(false);
  const [bgColorId, setBgColorId] = useState<string>('none');
  const [showBgPicker, setShowBgPicker] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (userProfile?.privacy?.defaultPostAudience) {
      setPrivacy(userProfile.privacy.defaultPostAudience);
    }
  }, [userProfile?.privacy?.defaultPostAudience]);

  useEffect(() => {
    if (autoFocus && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    return () => {
      selectedItems.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, [selectedItems]);

  const clearMedia = () => {
    selectedItems.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setSelectedItems([]);
    setMediaType('none');
    if (imageInputRef.current) imageInputRef.current.value = '';
    if (videoInputRef.current) videoInputRef.current.value = '';
  };

  const removeMediaAt = (idx: number) => {
    setSelectedItems((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target.previewUrl);
      const next = prev.filter((_, i) => i !== idx);
      if (next.length === 0) setMediaType('none');
      return next;
    });
  };

  const handleImagesChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const valid: SelectedMediaItem[] = [];
    for (const file of files.slice(0, MAX_IMAGES_COUNT)) {
      if (!file.type.startsWith('image/')) {
        onToast('error', `${file.name} is not a valid image file.`);
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        onToast('error', `${file.name} exceeds 15 MB.`);
        continue;
      }
      valid.push({ file, previewUrl: URL.createObjectURL(file) });
    }

    if (valid.length === 0) return;

    // Clear previous video if switching from video to images
    if (mediaType === 'video') {
      selectedItems.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      setSelectedItems(valid);
    } else {
      setSelectedItems((prev) => [...prev, ...valid].slice(0, MAX_IMAGES_COUNT));
    }
    setMediaType('image');
    setBgColorId('none');
    setShowBgPicker(false);
    if (imageInputRef.current) imageInputRef.current.value = '';
  };

  const handleVideoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      onToast('error', 'Please select a valid video file (MP4, WebM, MOV).');
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      onToast('error', 'Video must be smaller than 60 MB.');
      return;
    }

    selectedItems.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setSelectedItems([{ file, previewUrl: URL.createObjectURL(file) }]);
    setMediaType('video');
    setBgColorId('none');
    setShowBgPicker(false);
    if (videoInputRef.current) videoInputRef.current.value = '';
  };

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();

    if (!user) {
      onOpenAuth();
      return;
    }

    if (!isFirebaseConfigured || !db) {
      onToast('error', 'Connect your Firebase project in src/firebase.ts before posting.');
      return;
    }

    const trimmedCaption = caption.trim();
    if (!trimmedCaption && selectedItems.length === 0) {
      onToast('info', 'Write a caption or attach a photo/video to share.');
      return;
    }

    setUploading(true);
    setUploadProgress(0);

    try {
      const uploadedURLs: string[] = [];
      const storagePaths: string[] = [];
      let usedFallback = false;

      if (selectedItems.length > 0 && mediaType !== 'none') {
        for (let i = 0; i < selectedItems.length; i++) {
          const item = selectedItems[i];
          const safeName = item.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const storagePath = `posts/${user.uid}/${Date.now()}_${i}_${safeName}`;

          const res = await uploadMediaFile(item.file, storagePath, (pct) => {
            const overall = Math.round(
              ((i + pct / 100) / selectedItems.length) * 100
            );
            setUploadProgress(overall);
          });

          uploadedURLs.push(res.url);
          if (res.storagePath) storagePaths.push(res.storagePath);
          if (res.usedFallback) usedFallback = true;
        }
      }

      const postsPath = 'posts';
      const useBgColor =
        mediaType === 'none' && trimmedCaption.length > 0 && trimmedCaption.length <= 220 && bgColorId !== 'none'
          ? bgColorId
          : null;

      try {
        await addDoc(collection(db, postsPath), {
          text: trimmedCaption.slice(0, MAX_CAPTION_LENGTH),
          mediaURL: uploadedURLs[0] ?? null,
          mediaURLs: uploadedURLs,
          mediaType,
          storagePaths,
          privacy,
          feeling: feeling || null,
          bgColor: useBgColor,
          sharedFrom: null,
          userId: user.uid,
          userName:
            userProfile?.displayName ||
            user.displayName ||
            user.email?.split('@')[0] ||
            'Creator',
          userPhoto: userProfile?.photoURL || user.photoURL || null,
          userEmail: user.email || null,
          timestamp: serverTimestamp(),
          likesCount: 0,
          reactionCounts: { ...EMPTY_REACTION_COUNTS },
          commentsCount: 0,
        });
      } catch (firestoreErr) {
        throw handleFirestoreError(firestoreErr, OperationType.CREATE, postsPath);
      }

      setCaption('');
      clearMedia();
      setFeeling('');
      setBgColorId('none');
      setShowFeelingPicker(false);
      setShowBgPicker(false);
      setUploadProgress(0);
      onToast(
        'success',
        usedFallback
          ? 'Post published with optimized image!'
          : 'Your post is live!'
      );
      onPublished?.();
    } catch (err) {
      console.error('Failed to publish post:', err);
      onToast(
        'error',
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Could not publish post. Check your Firestore & Storage rules.'
      );
    } finally {
      setUploading(false);
    }
  };

  if (!user) {
    return (
      <section className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100">
              Share something with friends
            </h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
              Sign in with Google or email to post stories, photos, reels, and reactions.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In to Post</span>
          </button>
        </div>
      </section>
    );
  }

  const activeBg = POST_BACKGROUNDS.find((b) => b.id === bgColorId);
  const canShowBgCanvas =
    mediaType === 'none' && bgColorId !== 'none' && caption.length <= 220;
  const canSubmit = (caption.trim().length > 0 || selectedItems.length > 0) && !uploading;

  return (
    <section
      aria-label="Create a new post"
      className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5"
    >
      <form onSubmit={handlePublish}>
        <div className="flex items-start gap-3.5">
          <Avatar
            src={userProfile?.photoURL || user.photoURL}
            name={userProfile?.displayName || user.displayName || user.email}
            size="md"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {userProfile?.displayName || user.displayName || user.email?.split('@')[0]}
                </span>
                {feeling && (
                  <span className="text-xs text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1">
                    <span>is {feeling.toLowerCase()}</span>
                    <button
                      type="button"
                      onClick={() => setFeeling('')}
                      aria-label="Clear feeling"
                      className="hover:text-rose-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
              </div>

              {/* Privacy Selector */}
              <div className="flex items-center gap-1.5">
                <label htmlFor="post-privacy" className="sr-only">
                  Post audience
                </label>
                <div className="relative inline-flex items-center">
                  {privacy === 'public' && (
                    <Globe className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 pointer-events-none" />
                  )}
                  {privacy === 'friends' && (
                    <Users className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 pointer-events-none" />
                  )}
                  {privacy === 'only_me' && (
                    <Lock className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 pointer-events-none" />
                  )}
                  <select
                    id="post-privacy"
                    value={privacy}
                    onChange={(e) => setPrivacy(e.target.value as PostPrivacy)}
                    className="min-h-[32px] pl-7 pr-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200/80 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                  >
                    <option value="public">Public</option>
                    <option value="friends">Friends</option>
                    <option value="only_me">Only Me</option>
                  </select>
                </div>
              </div>
            </div>

            {canShowBgCanvas && activeBg ? (
              <div
                className={`mt-2 rounded-2xl p-6 min-h-[160px] flex items-center justify-center ${activeBg.className}`}
              >
                <textarea
                  ref={textareaRef}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={220}
                  rows={3}
                  disabled={uploading}
                  placeholder="Write a bold status..."
                  className="w-full resize-none bg-transparent text-center font-display text-xl font-bold leading-snug text-white placeholder:text-white/70 focus:outline-none"
                />
              </div>
            ) : (
              <textarea
                ref={textareaRef}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={MAX_CAPTION_LENGTH}
                rows={3}
                disabled={uploading}
                placeholder="What's on your mind?"
                className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none disabled:opacity-60"
              />
            )}
          </div>
        </div>

        {/* Feeling / Activity Picker */}
        {showFeelingPicker && (
          <div className="mt-3 p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                How are you feeling or what are you doing?
              </span>
              <button
                type="button"
                onClick={() => setShowFeelingPicker(false)}
                className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                Done
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FEELINGS_LIST.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setFeeling(item);
                    setShowFeelingPicker(false);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                    feeling === item
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Background Color Picker (for short text posts) */}
        {showBgPicker && mediaType === 'none' && (
          <div className="mt-3 p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              Text Background
            </span>
            <div className="flex items-center gap-2">
              {POST_BACKGROUNDS.map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => setBgColorId(bg.id)}
                  aria-label={`Background ${bg.label}`}
                  className={`w-7 h-7 rounded-lg border ${
                    bg.id === 'none'
                      ? 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700'
                      : `${bg.className} border-transparent`
                  } ${bgColorId === bg.id ? 'ring-2 ring-blue-600 ring-offset-2 dark:ring-offset-zinc-950' : ''}`}
                />
              ))}
            </div>
          </div>
        )}

        {/* Multi-Image / Video Preview */}
        {selectedItems.length > 0 && (
          <div className="mt-3">
            {mediaType === 'video' ? (
              <div className="relative rounded-2xl overflow-hidden bg-black border border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={clearMedia}
                  disabled={uploading}
                  aria-label="Remove video"
                  className="absolute top-3 right-3 z-10 min-w-[36px] min-h-[36px] rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
                <video
                  src={selectedItems[0].previewUrl}
                  controls
                  playsInline
                  className="w-full max-h-[360px]"
                />
              </div>
            ) : (
              <div
                className={`grid gap-2 ${
                  selectedItems.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                }`}
              >
                {selectedItems.map((item, idx) => (
                  <div
                    key={item.previewUrl}
                    className="relative rounded-2xl overflow-hidden bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
                  >
                    <button
                      type="button"
                      onClick={() => removeMediaAt(idx)}
                      disabled={uploading}
                      aria-label="Remove image"
                      className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <img
                      src={item.previewUrl}
                      alt={`Upload preview ${idx + 1}`}
                      className={`w-full object-cover ${
                        selectedItems.length === 1 ? 'max-h-[360px]' : 'h-44'
                      }`}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Upload Progress Bar */}
        {uploading && selectedItems.length > 0 && (
          <div
            className="mt-3.5 space-y-1.5"
            role="progressbar"
            aria-valuenow={uploadProgress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="flex items-center justify-between text-xs font-medium text-zinc-600 dark:text-zinc-300">
              <span>
                Uploading {mediaType === 'image' ? `${selectedItems.length} photo(s)` : 'video'}...
              </span>
              <span className="font-mono tabular-nums">{uploadProgress}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-[width] duration-150 ease-out rounded-full"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Composer Toolbar */}
        <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-0.5 sm:gap-1 flex-wrap">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleImagesChange}
              className="hidden"
              disabled={uploading}
            />
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              onChange={handleVideoChange}
              className="hidden"
              disabled={uploading}
            />

            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={uploading}
              className="min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ImagePlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Photos</span>
            </button>

            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              disabled={uploading}
              className="min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Video className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <span>Video</span>
            </button>

            <button
              type="button"
              onClick={() => setShowFeelingPicker((p) => !p)}
              disabled={uploading}
              className="min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Smile className="w-4 h-4 text-amber-500" />
              <span className="hidden sm:inline">Feeling</span>
            </button>

            {mediaType === 'none' && (
              <button
                type="button"
                onClick={() => setShowBgPicker((p) => !p)}
                disabled={uploading}
                aria-label="Choose text background"
                className="min-h-[44px] px-2.5 py-2 rounded-xl text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Palette className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            {uploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Posting...</span>
              </>
            ) : (
              <>
                <span>Post</span>
                <Send className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
