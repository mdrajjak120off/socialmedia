import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  X,
  Send,
  ImagePlus,
  Smile,
  Loader2,
  MessageSquare,
  ArrowLeft,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { uploadMediaFile } from '../utils/mediaUpload';
import { formatRelativeTime } from '../utils/formatters';
import { Avatar } from './Avatar';
import type { ChatMessage, UserProfile } from '../types';

interface MessengerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  currentUserProfile: UserProfile | null;
  allUsers: UserProfile[];
  initialPartner: UserProfile | null;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '🎉', '🔥', '🙏', '👋'];

export function MessengerDrawer({
  isOpen,
  onClose,
  currentUser,
  currentUserProfile,
  allUsers,
  initialPartner,
  onToast,
}: MessengerDrawerProps) {
  const [selectedPartner, setSelectedPartner] = useState<UserProfile | null>(initialPartner);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialPartner) {
      setSelectedPartner(initialPartner);
    }
  }, [initialPartner]);

  const chatId =
    currentUser && selectedPartner
      ? [currentUser.uid, selectedPartner.uid].sort().join('_')
      : null;

  useEffect(() => {
    if (!isOpen || !db || !chatId) {
      setMessages([]);
      return;
    }

    const msgPath = `chats/${chatId}/messages`;
    const msgQuery = query(
      collection(db, 'chats', chatId, 'messages'),
      orderBy('timestamp', 'asc'),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      msgQuery,
      (snapshot) => {
        const list: ChatMessage[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            senderId: String(data.senderId ?? ''),
            text: String(data.text ?? ''),
            imageURL: data.imageURL ?? null,
            timestamp: data.timestamp ?? null,
          };
        });
        setMessages(list);
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, msgPath);
      }
    );

    return unsubscribe;
  }, [isOpen, chatId]);

  if (!isOpen) return null;

  const blockedSet = new Set(currentUserProfile?.blockedUsers ?? []);
  const contacts = currentUser
    ? allUsers.filter(
        (u) =>
          u.uid !== currentUser.uid &&
          !u.banned &&
          !blockedSet.has(u.uid) &&
          !(u.blockedUsers ?? []).includes(currentUser.uid)
      )
    : [];

  const sendMessage = async (msgText: string, imageURL: string | null = null) => {
    if (!db || !currentUser || !selectedPartner || !chatId) return;
    if (!msgText.trim() && !imageURL) return;

    setSending(true);
    try {
      await setDoc(
        doc(db, 'chats', chatId),
        {
          participants: [currentUser.uid, selectedPartner.uid],
          lastMessage: imageURL ? '[Photo]' : msgText.trim().slice(0, 80),
          lastSenderId: currentUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await addDoc(collection(db, 'chats', chatId, 'messages'), {
        senderId: currentUser.uid,
        text: msgText.trim(),
        imageURL,
        timestamp: serverTimestamp(),
      });

      await addDoc(collection(db, 'notifications'), {
        toUserId: selectedPartner.uid,
        fromUserId: currentUser.uid,
        fromUserName:
          currentUserProfile?.displayName ||
          currentUser.displayName ||
          currentUser.email?.split('@')[0] ||
          'Someone',
        fromUserPhoto: currentUserProfile?.photoURL || currentUser.photoURL || null,
        type: 'message',
        message: imageURL ? 'sent you a photo' : `messaged: "${msgText.trim().slice(0, 45)}"`,
        read: false,
        timestamp: serverTimestamp(),
      }).catch(() => {});

      setText('');
      setShowEmojis(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `chats/${chatId}/messages`);
      onToast('error', 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await sendMessage(text);
  };

  const handleImageAttachment = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser || !chatId) return;
    if (!file.type.startsWith('image/')) {
      onToast('error', 'Please select an image file.');
      return;
    }

    setSending(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const res = await uploadMediaFile(
        file,
        `chats/${chatId}/${Date.now()}_${safeName}`
      );
      await sendMessage(text, res.url);
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Could not attach image.'
      );
      setSending(false);
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Messenger chat"
    >
      <div className="w-full max-w-2xl h-full bg-white dark:bg-zinc-950 border-l border-zinc-200 dark:border-zinc-800 flex flex-col shadow-2xl">
        {/* Top Bar */}
        <div className="h-14 px-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {selectedPartner && (
              <button
                type="button"
                onClick={() => setSelectedPartner(null)}
                aria-label="Back to conversations"
                className="sm:hidden min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <MessageSquare className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2 className="font-display text-base font-bold truncate">Messenger</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Messenger"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!currentUser ? (
          <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-zinc-500">
            Sign in to chat with friends in real time.
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex">
            {/* Contacts Column */}
            <aside
              className={`${
                selectedPartner ? 'hidden sm:flex' : 'flex'
              } w-full sm:w-64 flex-col border-r border-zinc-200 dark:border-zinc-800 overflow-y-auto p-2.5 space-y-1`}
            >
              <p className="px-2.5 py-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                People ({contacts.length})
              </p>
              {contacts.length === 0 ? (
                <p className="px-2.5 py-4 text-xs text-zinc-500">
                  No contacts available yet.
                </p>
              ) : (
                contacts.map((person) => (
                  <button
                    key={person.uid}
                    type="button"
                    onClick={() => setSelectedPartner(person)}
                    className={`w-full min-h-[52px] px-2.5 py-2 rounded-2xl flex items-center gap-3 text-left transition-colors ${
                      selectedPartner?.uid === person.uid
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'hover:bg-zinc-100 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <Avatar src={person.photoURL} name={person.displayName} size="sm" />
                      {person.isOnline && (
                        <span
                          aria-label="Online"
                          className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-zinc-950"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">{person.displayName}</p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {person.isOnline ? 'Active now' : `@${person.username}`}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </aside>

            {/* Active Chat Thread */}
            <div
              className={`${
                selectedPartner ? 'flex' : 'hidden sm:flex'
              } flex-1 flex-col min-w-0`}
            >
              {!selectedPartner ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-zinc-500">
                  <MessageSquare className="w-8 h-8 mb-2 text-zinc-400" />
                  <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    Select a conversation
                  </p>
                  <p className="text-xs mt-1">
                    Send text messages, emojis, and photos in real time.
                  </p>
                </div>
              ) : (
                <>
                  {/* Chat Partner Header */}
                  <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-3">
                    <div className="relative">
                      <Avatar
                        src={selectedPartner.photoURL}
                        name={selectedPartner.displayName}
                        size="sm"
                      />
                      {selectedPartner.isOnline && (
                        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-zinc-950" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {selectedPartner.displayName}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {selectedPartner.isOnline ? 'Online' : 'Offline'}
                      </p>
                    </div>
                  </div>

                  {/* Messages Feed */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {messages.length === 0 ? (
                      <div className="py-12 text-center text-xs text-zinc-500">
                        Say hello to {selectedPartner.displayName}
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isMine = msg.senderId === currentUser.uid;
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${
                              isMine ? 'items-end' : 'items-start'
                            }`}
                          >
                            <div
                              className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm space-y-1.5 ${
                                isMine
                                  ? 'bg-blue-600 text-white rounded-br-md'
                                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 rounded-bl-md'
                              }`}
                            >
                              {msg.imageURL && (
                                <img
                                  src={msg.imageURL}
                                  alt="Chat attachment"
                                  referrerPolicy="no-referrer"
                                  className="rounded-xl max-h-56 object-cover"
                                />
                              )}
                              {msg.text && (
                                <p className="whitespace-pre-wrap break-words leading-snug">
                                  {msg.text}
                                </p>
                              )}
                            </div>
                            <span className="text-[10px] text-zinc-400 mt-1 px-1">
                              {formatRelativeTime(msg.timestamp)}
                            </span>
                          </div>
                        );
                      })
                    )}
                    <div ref={bottomRef} />
                  </div>

                  {/* Emoji Popover */}
                  {showEmojis && (
                    <div className="px-4 py-2 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-1.5 bg-zinc-50 dark:bg-zinc-900">
                      {QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setText((prev) => prev + em)}
                          className="w-9 h-9 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-800 text-lg flex items-center justify-center"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Message Composer */}
                  <form
                    onSubmit={handleSubmit}
                    className="p-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-2"
                  >
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageAttachment}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      disabled={sending}
                      aria-label="Attach image"
                      className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <ImagePlus className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEmojis((p) => !p)}
                      aria-label="Toggle emojis"
                      className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <Smile className="w-5 h-5" />
                    </button>
                    <input
                      type="text"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="Write a message..."
                      disabled={sending}
                      className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="submit"
                      disabled={sending || !text.trim()}
                      aria-label="Send message"
                      className="min-w-[42px] min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center disabled:opacity-40"
                    >
                      {sending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
