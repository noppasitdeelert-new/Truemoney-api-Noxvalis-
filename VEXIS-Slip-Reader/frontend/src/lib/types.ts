export type SlipStatus =
  | 'VERIFIED'
  | 'DUPLICATE'
  | 'WRONG_ACCOUNT'
  | 'PENDING'
  | 'REJECTED'
  | 'OCR_FAILED'
  | 'UNVERIFIED';

export type Role = 'ADMIN' | 'ANALYST' | 'VIEWER';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface ReceivingAccount {
  id: string;
  label: string;
  bankCode: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  accountNumberMasked: string;
  promptpayId: string | null;
  isPrimary: boolean;
  isActive: boolean;
  verifiedAt: string | null;
  verificationNote: string | null;
  createdAt: string;
  _count?: { slips: number };
}

export interface ParsedSlip {
  bankCode?: string;
  bankName?: string;
  senderName?: string;
  senderAccount?: string;
  receiverName?: string;
  receiverAccount?: string;
  amount?: number;
  currency: string;
  transferAt?: string;
  dateText?: string;
  reference?: string;
  providerTransactionId?: string;
  warnings: string[];
  rawLines: string[];
}

export interface Slip {
  id: string;
  status: SlipStatus;
  imagePath: string;
  imageMime: string;
  imageSize: number;
  imageSha256: string;
  ocrText: string | null;
  ocrConfidence: number | null;
  parsed: ParsedSlip | null;
  senderName: string | null;
  senderAccount: string | null;
  receiverName: string | null;
  receiverAccount: string | null;
  bankName: string | null;
  bankCode: string | null;
  amount: string | null;
  currency: string;
  transferAt: string | null;
  reference: string | null;
  providerTransactionId: string | null;
  verificationNote: string | null;
  rejectionReason: string | null;
  transactionId: string | null;
  duplicateOfId: string | null;
  receivingAccountId: string | null;
  createdAt: string;
  updatedAt: string;
  receivingAccount?: Pick<ReceivingAccount, 'id' | 'label' | 'accountNumberMasked'> | null;
  verificationLogs?: VerificationLog[];
  duplicateOf?: { id: string; createdAt: string; status: SlipStatus } | null;
}

export interface VerificationLog {
  id: string;
  status: SlipStatus;
  reason: string;
  provider: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface SlipReadResponse {
  slip: Slip;
  ocr: {
    success: boolean;
    confidence: number | null;
    engine: string;
    durationMs: number | null;
    variant: string | null;
    error: string | null;
    text: string | null;
  };
  parsed: ParsedSlip | null;
  warnings: string[];
  verification: VerificationOutcome | null;
  disclaimer: string;
}

export interface VerificationOutcome {
  slipId: string;
  status: SlipStatus;
  reason: string;
  provider: string;
  transactionId: string | null;
  duplicateOfId: string | null;
  checks: Record<string, unknown>;
  slip?: Slip;
}

export interface StatementEntry {
  id: string;
  rowIndex: number;
  occurredAt: string | null;
  dateText: string | null;
  timeText: string | null;
  description: string | null;
  amountIn: string | null;
  amountOut: string | null;
  balance: string | null;
  direction: 'IN' | 'OUT' | null;
  parseWarning: string | null;
  isPossibleDuplicate: boolean;
  groupKey: string | null;
}

export interface Statement {
  id: string;
  originalName: string;
  filename: string;
  mime: string;
  size: number;
  sha256: string;
  status: 'PENDING' | 'PARSED' | 'PARTIAL' | 'FAILED';
  sourceFormat: 'csv' | 'xlsx' | 'pdf';
  totalIn: string;
  totalOut: string;
  entryCount: number;
  openingBalance: string | null;
  closingBalance: string | null;
  parseErrors: Array<{ rowIndex: number; reason: string }> | null;
  metadata: { warnings?: string[] } | null;
  createdAt: string;
}

export interface StatementReadResponse {
  statement: Statement;
  entries: Array<
    StatementEntry & {
      amountIn: number | null;
      amountOut: number | null;
      balance: number | null;
      isPossibleDuplicate: boolean;
      direction: 'IN' | 'OUT' | null;
      raw?: Record<string, unknown>;
      parseWarning?: string | null;
      groupKey?: string | null;
    }
  >;
  errors: Array<{ rowIndex: number; reason: string }>;
  warnings: string[];
  summary: {
    totalIn: number;
    totalOut: number;
    entryCount: number;
    openingBalance: number | null;
    closingBalance: number | null;
  };
  disclaimer: string;
}

export interface StatementGroup {
  date?: string;
  month?: string;
  in: number;
  out: number;
  count: number;
}

export interface ApiToken {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string[];
  rateLimitPerMin: number;
  isActive: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  owner?: { id: string; email: string; name: string };
  requestCount?: number;
}

export interface Transaction {
  id: string;
  provider: string;
  providerTransactionId: string;
  reference: string | null;
  amount: string;
  currency: string;
  status: 'SUCCESS' | 'PENDING' | 'FAILED' | 'UNKNOWN';
  senderName: string | null;
  senderAccount: string | null;
  receiverName: string | null;
  receiverAccount: string | null;
  occurredAt: string;
  verifiedAt: string | null;
  createdAt: string;
  slips?: Array<{ id: string; status: SlipStatus; createdAt: string }>;
}

export interface DashboardSummary {
  slips: {
    total: number;
    last24h: number;
    byStatus: Record<SlipStatus, number>;
  };
  statements: { count: number; totalIn: number; totalOut: number; entries: number };
  accounts: { active: number };
  api: { activeTokens: number; requests24h: number };
  provider: { name: string; configured: boolean };
  verificationMode: string;
}

export interface ChartPoint {
  day: string;
  total: number;
  verified: number;
  duplicate: number;
  pending: number;
  rejected: number;
  amount: number;
}

export interface DashboardCharts {
  daily: ChartPoint[];
  monthly: ChartPoint[];
  statementFlow: Array<{ day: string; in: number; out: number; count: number }>;
  apiUsage: Array<{ day: string; count: number }>;
  latestSlips: Array<{
    id: string;
    status: SlipStatus;
    amount: string | null;
    currency: string;
    bankName: string | null;
    reference: string | null;
    createdAt: string;
  }>;
}

export interface SystemInfo {
  app: {
    name: string;
    owner: string;
    version: string;
    environment: string;
    apiUrl: string;
    startedAt: string;
  };
  limits: {
    maxSlipUploadMb: number;
    maxStatementUploadMb: number;
    rateLimitPerMin: number;
  };
  verification: {
    mode: string;
    provider: string;
    configured: boolean;
    requireDestinationAccount: boolean;
    maxAgeHours: number;
    amountTolerance: number;
    autoVerifyOnRead: boolean;
  };
  ocr: { engine: string; languages: string; langPath: string | null };
  storage: { uploadDir: string; writable: boolean };
  security: { jwtExpiresIn: string; trustProxy: boolean };
}

export interface AuditLog {
  id: string;
  actorType: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
  actor: { id: string; email: string; name: string } | null;
}

export interface ApiRequestLog {
  id: string;
  method: string;
  path: string;
  statusCode: number;
  ip: string | null;
  durationMs: number;
  createdAt: string;
  apiToken: { id: string; name: string; tokenPrefix: string } | null;
}

export interface Paginated<T> {
  data: T[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}
