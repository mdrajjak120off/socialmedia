import type { Timestamp } from 'firebase/firestore';

export type MediaType = 'none' | 'image' | 'video';
export type PostPrivacy = 'public' | 'friends' | 'only_me';
export type ReactionType = 'like' | 'love' | 'haha' | 'wow' | 'sad' | 'angry';

export interface UserPrivacySettings {
  defaultPostAudience: PostPrivacy;
  whoCanSendRequests: 'everyone' | 'friends_of_friends';
  friendsListVisibility: PostPrivacy;
}

export interface UserPreferences {
  theme: 'light' | 'dark';
  notifyLikes: boolean;
  notifyComments: boolean;
  notifyFriendRequests: boolean;
  notifyMessages: boolean;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  username: string;
  email: string | null;
  photoURL: string | null;
  coverURL: string | null;
  bio: string;
  work: string;
  education: string;
  city: string;
  relationshipStatus: string;
  joinedAt: Timestamp | Date | null;
  lastActiveAt?: Timestamp | Date | null;
  isOnline?: boolean;
  banned?: boolean;
  friends: string[];
  friendRequestsSent: string[];
  friendRequestsReceived: string[];
  blockedUsers: string[];
  savedPosts: string[];
  privacy: UserPrivacySettings;
  preferences: UserPreferences;
}

export interface SharedPostSnapshot {
  postId: string;
  userName: string;
  text: string;
  mediaURL: string | null;
  mediaType: MediaType;
}

export interface Post {
  id: string;
  text: string;
  mediaURL: string | null;
  mediaURLs: string[];
  mediaType: MediaType;
  storagePaths?: string[];
  privacy: PostPrivacy;
  feeling?: string | null;
  bgColor?: string | null;
  sharedFrom?: SharedPostSnapshot | null;
  userId: string;
  userName: string;
  userPhoto: string | null;
  userEmail?: string | null;
  timestamp: Timestamp | Date | null;
  likesCount: number;
  reactionCounts: Record<ReactionType, number>;
  commentsCount: number;
}

export interface CommentItem {
  id: string;
  postId: string;
  parentId: string | null;
  text: string;
  userId: string;
  userName: string;
  userPhoto: string | null;
  timestamp: Timestamp | Date | null;
}

export interface Story {
  id: string;
  userId: string;
  userName: string;
  userPhoto: string | null;
  mediaURL: string;
  mediaType: 'image' | 'video';
  caption?: string;
  textColor?: string;
  timestamp: Timestamp | Date | null;
  expiresAt: number;
}

export interface NotificationItem {
  id: string;
  toUserId: string;
  fromUserId: string;
  fromUserName: string;
  fromUserPhoto: string | null;
  type: 'reaction' | 'comment' | 'friend_request' | 'friend_accept' | 'message' | 'share';
  postId?: string | null;
  message: string;
  read: boolean;
  timestamp: Timestamp | Date | null;
}

export interface ChatThread {
  id: string;
  participants: string[];
  lastMessage: string;
  lastSenderId: string;
  updatedAt: Timestamp | Date | null;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  text: string;
  imageURL?: string | null;
  timestamp: Timestamp | Date | null;
}

export interface ReportItem {
  id: string;
  postId: string;
  postAuthorId: string;
  postAuthorName: string;
  postPreview: string;
  reportedBy: string;
  reporterName: string;
  reason: string;
  status: 'pending' | 'dismissed' | 'resolved';
  timestamp: Timestamp | Date | null;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export type AppTab = 'home' | 'reels' | 'friends' | 'notifications' | 'menu' | 'profile';
export type MediaFilter = 'all' | 'image' | 'video' | 'text';
