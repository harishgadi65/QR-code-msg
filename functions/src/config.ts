function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

export const config = {
  drive: {
    clientId: () => required('GOOGLE_DRIVE_CLIENT_ID'),
    clientSecret: () => required('GOOGLE_DRIVE_CLIENT_SECRET'),
    refreshToken: () => required('GOOGLE_DRIVE_REFRESH_TOKEN'),
    rootFolderId: () => required('GOOGLE_DRIVE_ROOT_FOLDER_ID'),
  },
  // New uploads go here instead of Google Drive (see services/storageService.ts) —
  // Cloudflare R2, an S3-compatible bucket, chosen over Firebase Storage (requires
  // the paid Blaze plan to even enable) and over Drive (its OAuth refresh token
  // keeps expiring every 7 days while our Google app sits in "Testing" status).
  // Existing memories already saved to Drive are left as-is; only new saves use this.
  storage: {
    bucketName: () => process.env.R2_BUCKET_NAME ?? 'qr-memories',
    accountEndpoint: () => required('R2_ENDPOINT'),
    accessKeyId: () => required('R2_ACCESS_KEY_ID'),
    secretAccessKey: () => required('R2_SECRET_ACCESS_KEY'),
    // The bucket's public r2.dev (or custom-domain) base URL, e.g.
    // https://pub-xxxxxxxx.r2.dev — enabled once in the R2 bucket's Settings tab.
    publicBaseUrl: () => required('R2_PUBLIC_BASE_URL'),
    allowedOrigins: () =>
      (process.env.STORAGE_CORS_ORIGINS ?? 'https://harishgadi65.github.io,http://localhost:5173,http://127.0.0.1:5173').split(
        ',',
      ),
  },
  limits: {
    maxVideoDurationSeconds: Number(process.env.MAX_VIDEO_DURATION_SECONDS ?? 30),
    maxVideoSizeMb: Number(process.env.MAX_VIDEO_SIZE_MB ?? 80),
    maxAudioDurationSeconds: Number(process.env.MAX_AUDIO_DURATION_SECONDS ?? 60),
    maxAudioSizeMb: Number(process.env.MAX_AUDIO_SIZE_MB ?? 15),
    maxPhotoSizeMb: Number(process.env.MAX_PHOTO_SIZE_MB ?? 25),
    // 2000 chars comfortably covers the client's 150-word cap (~1000-1200 chars
    // for typical English) plus headroom for longer words.
    maxMessageLength: Number(process.env.MAX_MESSAGE_LENGTH ?? 2000),
    maxNameLength: Number(process.env.MAX_NAME_LENGTH ?? 60),
    // Generous enough to cover a slow mobile upload directly to Drive (see
    // routes/customerQr.ts's upload-init/finalize split) without the QR getting
    // reclaimed as abandoned while a legitimate upload is still in flight.
    pendingUploadTimeoutMs: Number(process.env.PENDING_UPLOAD_TIMEOUT_MS ?? 8 * 60 * 1000),
    // Optional privacy controls the uploader can set at save time (see
    // routes/customerQr.ts's finalize) — how far out an auto-expiry can be set,
    // and the highest view limit they're allowed to pick.
    maxMemoryExpiryDays: Number(process.env.MAX_MEMORY_EXPIRY_DAYS ?? 10),
    minMemoryScanLimit: Number(process.env.MIN_MEMORY_SCAN_LIMIT ?? 5),
    maxMemoryScanLimit: Number(process.env.MAX_MEMORY_SCAN_LIMIT ?? 10),
    // PIN-gate throttling (see services/pinAuth.ts and routes/customerQr.ts's
    // verify-pin) — a 4-digit PIN only has 10,000 combinations, so without a lockout
    // it could just be guessed by brute force.
    maxPinAttempts: Number(process.env.MAX_PIN_ATTEMPTS ?? 5),
    pinLockoutMs: Number(process.env.PIN_LOCKOUT_MS ?? 15 * 60 * 1000),
  },
  appBaseUrl: () => process.env.APP_BASE_URL ?? '',
  // Off by default: flips on once Google sign-in is enabled in the Firebase console
  // and the team is ready to require it before a customer can upload. See
  // routes/customerQr.ts's upload-init/finalize.
  requireUploadSignIn: process.env.REQUIRE_UPLOAD_SIGNIN === 'true',
}
