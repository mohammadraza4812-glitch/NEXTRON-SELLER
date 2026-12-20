export type GameType = 'free_fire' | 'roblox';
export type ListingStatus = 'available' | 'sold';
export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'payment_verification'
  | 'processing'
  | 'completed'
  | 'rejected';
export type PaymentMethod = 'upi' | 'google_play_redeem' | 'bank_transfer';
export type AutoVerifyStatus =
  | 'auto_verified_format'
  | 'flagged_duplicate'
  | 'format_invalid'
  | 'amount_mismatch'
  | 'needs_manual_review';
export type VerificationStatus = 'pending_review' | 'approved' | 'rejected';

export interface HistoryEntry {
  at: string;
  actor: string;
  action: string;
}

export interface AutoVerifyCheck {
  check: string;
  passed: boolean;
  detail: string;
}

export interface Listing {
  id: number;
  gameType: GameType;
  title: string;
  description: string;
  priceInr: number;
  status: ListingStatus;
  published: boolean;
  featured: boolean;
  level: number;
  rank: string;
  diamondsOrRobux: number;
  rareItems: string;
  region: string;
  screenshots: string[];
  history: HistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface BuyerUser {
  id: number;
  username: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  status: 'active' | 'suspended';
  createdAt: string;
  totalOrders?: number;
  completedOrders?: number;
}

export interface AdminUser {
  id: number;
  username: string;
  displayName: string;
  createdAt: string;
}

export interface PaymentSubmission {
  id: number;
  orderId: number;
  orderCode?: string;
  orderStatus?: OrderStatus;
  expectedAmountInr?: number;
  listingTitle?: string;
  buyerId?: number;
  buyerUsername?: string;
  method: PaymentMethod;
  referenceMasked: string;
  submittedAmountInr: number;
  consentAcknowledged?: boolean;
  autoVerifyStatus: AutoVerifyStatus;
  autoVerifyScore: number;
  autoVerifyChecks: AutoVerifyCheck[];
  verificationStatus: VerificationStatus;
  verificationNote: string;
  verifiedAt?: string | null;
  createdAt: string;
}

export interface OrderRecord {
  id: number;
  orderCode: string;
  listingId: number | null;
  buyerId?: number;
  buyerUsername?: string;
  buyerDisplayName?: string;
  buyerContact: string;
  buyerNote: string;
  priceInrSnapshot: number;
  gameTypeSnapshot: GameType;
  listingTitleSnapshot: string;
  status: OrderStatus;
  adminNote: string;
  chatEnabled: boolean;
  history: HistoryEntry[];
  createdAt: string;
  updatedAt: string;
  conversationId: number | null;
  unreadForBuyer?: number;
  unreadForAdmin?: number;
  payments?: PaymentSubmission[];
}

export interface ConversationSummary {
  id: number;
  orderId: number;
  buyerId: number;
  lastMessagePreview: string;
  lastMessageAt: string;
  unreadForBuyer: number;
  unreadForAdmin: number;
  orderCode: string;
  orderStatus: OrderStatus;
  listingTitle: string;
  gameType: GameType;
  priceInr: number;
  buyerUsername: string;
  buyerDisplayName: string;
}

export interface ChatMessage {
  id: number;
  conversationId: number;
  senderType: 'buyer' | 'admin';
  senderId: number;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  buyerId: number;
  type:
    | 'order_accepted'
    | 'order_rejected'
    | 'order_status'
    | 'chat_message'
    | 'password_reset'
    | 'payment_verified';
  title: string;
  message: string;
  linkOrderId: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface PasswordResetRequestItem {
  id: number;
  buyerId: number;
  username: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  resolvedAt: string | null;
  createdAt: string;
}

export interface PublicConfig {
  paymentUpiId: string;
  acceptGooglePlayRedeem: boolean;
  autoVerifyEnabled: boolean;
  marketplaceNotice: string;
}

export interface AdminDashboardStats {
  totalBuyers: number;
  totalOrders: number;
  pendingRequests: number;
  acceptedOrders: number;
  paymentVerificationOrders: number;
  processingOrders: number;
  completedOrders: number;
  rejectedOrders: number;
  availableAccounts: number;
  soldAccounts: number;
  dailyUploads: number;
  pendingResets: number;
  pendingPayments: number;
  fastTrackReady: number;
  flaggedDuplicates: number;
}
