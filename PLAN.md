# E2EE Real-Time Chat App — Architecture & Implementation Plan

> **Non-Negotiable Rules**
> 1. **Small Steps Only**: Implement only the active requested step.
> 2. **No Custom Crypto**: Use `libsignal_protocol_dart` for Signal Protocol (X3DH, Double Ratchet, Sender Keys) and audited standard primitives (`cryptography` / WebCrypto) only for client-side attachment AEAD wrapping—never invent ciphers, PRNGs, or key-exchange math.
> 3. **Zero Server Knowledge**: Private identity keys, signed pre-keys, one-time pre-keys, ratchet state, and plaintext messages/media **never** leave the device.
> 4. **Strict RLS Everywhere**: Row Level Security (`ENABLE ROW LEVEL SECURITY`) is mandatory on every PostgreSQL table and every Supabase Storage bucket (`storage.objects`).
> 5. **Secrets & Migrations**: Keep secrets strictly in `.env` (gitignored) and Supabase Edge Function secrets; save all database changes as ordered SQL migrations in `supabase/migrations/`.
> 6. **Verify Every Step**: Run on **Android** and **Web**, fix all errors, and provide exact test steps before moving on.

---

## 1. Encryption Library Check (`libsignal_protocol_dart` on Android & Web)

### Compatibility Findings
- **Core Protocol (`libsignal_protocol_dart`)**:
  - Maintained by Mixin Network as a **100% pure Dart** implementation of the Signal Protocol (Curve25519/X25519, Ed25519, HKDF, AES-256-CBC + HMAC-SHA256, X3DH, Double Ratchet, Sender Keys).
  - **Zero `dart:ffi` or C/Rust native binaries**, so the protocol engine compiles and runs on both **Android** (Dart VM/AOT) and **Flutter Web** (dart2js / Wasm).
- **Critical Storage Caveat (`dart:io` & Persistence)**:
  - `libsignal_protocol_dart` only ships `InMemorySignalProtocolStore` out of the box.
  - Persistent stores that import `dart:io` (local file paths/SQLite files) **will fail to compile on Flutter Web**.
  - **Solution**: Define an abstract `LocalSignalStore` interface backed by conditional imports (`if (dart.library.io)` vs `if (dart.library.js_interop)`):
    - **Android**: Hardware-backed master key via `flutter_secure_storage` (Android Keystore) + encrypted local persistence (`drift` / SQLite or AES-GCM encrypted key-value store).
    - **Web**: Browser persistence via IndexedDB (`idb_shim` or `drift` Web) paired with WebCrypto key wrapping (`flutter_secure_storage` web adapter / `package:web`).
    - **Multi-Device Model**: Because browser storage is origin-scoped and non-transferable without key export, each Android install and each Web browser session registers as a distinct **`device`** (`device_id` + its own Identity KeyPair).
- **Environment Note**:
  - `flutter` and `dart` were not found on `PATH` in this workspace machine during planning. Step 1 will verify the local Flutter SDK setup and run a real `libsignal_protocol_dart` encrypt/decrypt smoke test on both Chrome (Web) and an Android emulator/device.
  - Notice that this workspace root currently also contains an unrelated `CampusOS` web project (`package.json`, `src/`, `supabase/`). To keep both projects isolated, the new Flutter chat app should live in its own dedicated directory (e.g., `chat_app/`) or dedicated repository—we will confirm exact placement before Step 1.

---

## 2. Folder Structure

```text
chat_app/
├── .env.example                        # Public template (SUPABASE_URL, SUPABASE_ANON_KEY, FCM_VAPID_KEY)
├── .env                                # Local secrets (gitignored, never committed)
├── .gitignore
├── pubspec.yaml
├── android/
│   └── app/
│       ├── google-services.json        # Firebase Android config (gitignored if sensitive / per-env)
│       └── src/main/AndroidManifest.xml
├── web/
│   ├── index.html
│   └── firebase-messaging-sw.js        # FCM Web background push handler (generic wake-up only)
├── lib/
│   ├── main.dart
│   ├── app.dart                        # Router, auth state listener, theme
│   ├── core/
│   │   ├── config/
│   │   │   └── env.dart                # Typed env loader (no service_role keys!)
│   │   ├── supabase/
│   │   │   └── supabase_client.dart    # Supabase client & Realtime wrapper
│   │   ├── errors/
│   │   │   └── app_failure.dart
│   │   └── utils/
│   │       └── base64_utils.dart
│   ├── features/
│   │   ├── auth/
│   │   │   ├── data/auth_repository.dart
│   │   │   └── presentation/login_screen.dart
│   │   ├── crypto/
│   │   │   ├── domain/
│   │   │   │   ├── signal_store_contract.dart
│   │   │   │   └── key_bundle_models.dart
│   │   │   ├── data/
│   │   │   │   ├── storage/
│   │   │   │   │   ├── secure_signal_store.dart          # Conditional export
│   │   │   │   │   ├── secure_signal_store_android.dart  # dart:io + Keystore/SQLite
│   │   │   │   │   └── secure_signal_store_web.dart      # package:web + IndexedDB/WebCrypto
│   │   │   │   ├── signal_protocol_service.dart          # X3DH, Double Ratchet, Sender Keys
│   │   │   │   ├── attachment_crypto_service.dart        # Client-side AES-256-GCM for files
│   │   │   │   └── key_directory_repository.dart         # Upload public keys & claim bundles
│   │   │   └── presentation/
│   │   │       └── safety_number_screen.dart             # Fingerprint / QR verification
│   │   ├── devices/
│   │   │   ├── data/device_repository.dart               # Register/list/revoke user devices
│   │   │   └── presentation/devices_screen.dart
│   │   ├── conversations/
│   │   │   ├── domain/conversation.dart
│   │   │   ├── data/conversation_repository.dart
│   │   │   └── presentation/
│   │   │       ├── conversation_list_screen.dart
│   │   │       └── new_chat_screen.dart
│   │   ├── chat/
│   │   │   ├── domain/decrypted_message.dart             # In-memory / local-cache UI model only
│   │   │   ├── data/
│   │   │   │   ├── message_repository.dart               # Fan-out ciphertext & Realtime subscribe
│   │   │   │   └── local_message_cache.dart              # Encrypted local cache (optional)
│   │   │   └── presentation/
│   │   │       ├── chat_screen.dart
│   │   │       └── widgets/message_bubble.dart
│   │   ├── media/
│   │   │   ├── data/encrypted_media_repository.dart      # Upload/download ciphertext blobs
│   │   │   └── presentation/encrypted_image_viewer.dart
│   │   └── notifications/
│   │       └── data/fcm_service.dart                     # Token registration & wake-up sync
├── test/
│   ├── crypto/
│   │   ├── signal_roundtrip_test.dart                    # Cross-device X3DH + Double Ratchet test
│   │   └── attachment_crypto_test.dart
│   └── widget_test.dart
└── supabase/
    ├── config.toml
    ├── migrations/
    │   ├── 0001_profiles_and_devices.sql
    │   ├── 0002_prekeys_and_claim_rpc.sql
    │   ├── 0003_conversations_and_messages.sql
    │   ├── 0004_encrypted_attachments_and_storage_rls.sql
    │   └── 0005_device_push_tokens_and_realtime.sql
    └── functions/
        └── send-push/
            └── index.ts                                  # Zero-plaintext FCM wake-up sender
```

---

## 3. Database Schema & Row Level Security (Supabase PostgreSQL)

### Design Principles
- **Public Keys Only**: `devices` and `one_time_prekeys` store only public Curve25519/Ed25519 keys and signatures.
- **Per-Device Ciphertext Fan-Out**: A logical `messages` row references multiple `message_ciphertexts` rows (one per active recipient device, plus sender's own other devices for multi-device sync). Each `message_ciphertexts` row holds a Signal Protocol envelope (`prekey` | `whisper` | `sender_key`) encrypted specifically for `recipient_device_uuid`.
- **Push Token Isolation**: FCM tokens live in `device_push_tokens` (readable/writable **only** by the owning user; read by the `send-push` Edge Function via `service_role`) so no other user can enumerate device push tokens.
- **Atomic One-Time PreKey Claim**: A `SECURITY DEFINER` RPC (`claim_prekey_bundle`) atomically pops **at most one** unconsumed `one_time_prekey` (`DELETE ... RETURNING` or `UPDATE consumed_at`) so concurrent senders cannot reuse the same one-time prekey.

### Tables & Columns

1. **`profiles`**
   - `id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`
   - `username text UNIQUE NOT NULL` (3–32 chars, lowercase alphanumeric + `_`)
   - `display_name text NOT NULL`
   - `bio text NOT NULL DEFAULT ''` (max 280 chars)
   - `avatar_url text` (private `avatars` storage object path `<user_id>/...`)
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `updated_at timestamptz NOT NULL DEFAULT now()`
   - **RLS**:
     - `SELECT`: any authenticated user (needed to search/start chats).
     - `INSERT` / `UPDATE`: `auth.uid() = id`.
   - **Storage (`avatars` bucket)**: private (`public = false`), `SELECT` for authenticated users, `INSERT` / `UPDATE` / `DELETE` restricted to `(storage.foldername(name))[1] = auth.uid()::text`.

2. **`devices`** (Public identity & signed pre-key directory)
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE`
   - `signal_device_id integer NOT NULL` (Signal Protocol integer device ID, unique per user)
   - `device_name text NOT NULL`
   - `platform text NOT NULL CHECK (platform IN ('android', 'web'))`
   - `registration_id integer NOT NULL`
   - `identity_key_pub text NOT NULL` (Base64 Curve25519 public identity key)
   - `signed_prekey_id integer NOT NULL`
   - `signed_prekey_pub text NOT NULL`
   - `signed_prekey_sig text NOT NULL`
   - `signed_prekey_updated_at timestamptz NOT NULL DEFAULT now()`
   - `revoked_at timestamptz`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `UNIQUE (user_id, signal_device_id)`
   - **RLS**:
     - `SELECT`: authenticated users (can fetch active `revoked_at IS NULL` public key material to establish X3DH sessions; owner can see all own devices).
     - `INSERT` / `UPDATE` / `DELETE`: `auth.uid() = user_id`.

3. **`device_push_tokens`** (Private push token isolation)
   - `device_uuid uuid PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE`
   - `user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE`
   - `fcm_token text NOT NULL`
   - `updated_at timestamptz NOT NULL DEFAULT now()`
   - **RLS**:
     - `SELECT` / `INSERT` / `UPDATE` / `DELETE`: `auth.uid() = user_id` ONLY. (Edge Function uses `service_role` to dispatch wake-up pushes.)

4. **`one_time_prekeys`** (Public ephemeral X3DH keys)
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `device_uuid uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE`
   - `user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE`
   - `key_id integer NOT NULL`
   - `public_key text NOT NULL`
   - `consumed_at timestamptz`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `UNIQUE (device_uuid, key_id)`
   - **RLS**:
     - `INSERT` / `DELETE`: `auth.uid() = user_id`.
     - `SELECT`: `auth.uid() = user_id` ONLY (other users do **not** query this table directly; they call `claim_prekey_bundle(target_device_uuid)` RPC which atomically marks one key consumed and returns the public bundle).

5. **`conversations`**
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `is_group boolean NOT NULL DEFAULT false`
   - `title text` (null for 1-to-1; for groups, either generic or client-encrypted)
   - `created_by uuid NOT NULL REFERENCES profiles(id)`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - **RLS**:
     - `SELECT`: user is a member in `conversation_members` (`is_conversation_member(id, auth.uid())`).
     - `INSERT`: `auth.uid() = created_by`.
     - `UPDATE`: member with `role = 'admin'` in `conversation_members`.

6. **`conversation_members`**
   - `conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE`
   - `user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE`
   - `role text NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member'))`
   - `joined_at timestamptz NOT NULL DEFAULT now()`
   - `PRIMARY KEY (conversation_id, user_id)`
   - **RLS**:
     - `SELECT`: `is_conversation_member(conversation_id, auth.uid())`.
     - `INSERT`: conversation creator (for initial members) or existing `admin`.
     - `DELETE`: `auth.uid() = user_id` (leave) or existing `admin` (remove).

7. **`messages`** (Message header — zero plaintext)
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE`
   - `sender_id uuid NOT NULL REFERENCES profiles(id)`
   - `sender_device_uuid uuid NOT NULL REFERENCES devices(id)`
   - `client_msg_id uuid NOT NULL` (idempotency key generated on client)
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `UNIQUE (sender_device_uuid, client_msg_id)`
   - **RLS**:
     - `SELECT`: `is_conversation_member(conversation_id, auth.uid())`.
     - `INSERT`: `auth.uid() = sender_id` AND `is_conversation_member(conversation_id, auth.uid())` AND `sender_device_uuid` belongs to `auth.uid()`.

8. **`message_ciphertexts`** (Per-device Signal Protocol envelopes)
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `message_id uuid NOT NULL REFERENCES messages(id) ON DELETE CASCADE`
   - `conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE`
   - `sender_id uuid NOT NULL REFERENCES profiles(id)`
   - `recipient_user_id uuid NOT NULL REFERENCES profiles(id)`
   - `recipient_device_uuid uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE`
   - `protocol_type text NOT NULL CHECK (protocol_type IN ('prekey', 'whisper', 'sender_key'))`
   - `ciphertext text NOT NULL` (Base64-encoded Signal ciphertext; includes encrypted body + any attachment key/IV/metadata)
   - `delivered_at timestamptz`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `UNIQUE (message_id, recipient_device_uuid)`
   - **RLS**:
     - `SELECT`: `auth.uid() = recipient_user_id` OR `auth.uid() = sender_id` (while still a member of `conversation_id`).
     - `INSERT`: `auth.uid() = sender_id` AND `is_conversation_member(conversation_id, auth.uid())`.
     - `UPDATE` (e.g., setting `delivered_at`): `auth.uid() = recipient_user_id`.
     - `DELETE`: `auth.uid() = recipient_user_id` (optional delete-after-acknowledge once stored locally on device).

9. **`encrypted_attachments`** (Metadata for encrypted Storage objects — no decryption keys)
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE`
   - `uploader_id uuid NOT NULL REFERENCES profiles(id)`
   - `storage_path text NOT NULL UNIQUE` (`<conversation_id>/<attachment_id>.bin`)
   - `size_bytes bigint NOT NULL CHECK (size_bytes > 0)`
   - `ciphertext_sha256 text NOT NULL`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - **RLS**:
     - `SELECT`: `is_conversation_member(conversation_id, auth.uid())`.
     - `INSERT`: `auth.uid() = uploader_id` AND `is_conversation_member(conversation_id, auth.uid())`.
     - `DELETE`: `auth.uid() = uploader_id`.

### Storage Bucket & RLS (`chat-media`)
- Private bucket `chat-media` (`public = false`).
- Object path convention: `<conversation_id>/<uuid>.bin`.
- `storage.objects` policies:
  - `SELECT`: `bucket_id = 'chat-media'` AND `is_conversation_member((storage.foldername(name))[1]::uuid, auth.uid())`.
  - `INSERT`: `bucket_id = 'chat-media'` AND `is_conversation_member((storage.foldername(name))[1]::uuid, auth.uid())`.
  - `DELETE`: `bucket_id = 'chat-media'` AND `owner = auth.uid()`.

### Indexes & Realtime
- Composite B-tree indexes:
  - `devices(user_id) WHERE revoked_at IS NULL`
  - `one_time_prekeys(device_uuid) WHERE consumed_at IS NULL`
  - `messages(conversation_id, created_at DESC)`
  - `message_ciphertexts(recipient_device_uuid, created_at DESC)`
- Realtime publication (`supabase_realtime`): add `message_ciphertexts` and `conversation_members` so clients receive encrypted envelopes over WebSocket immediately, filtered server-side by RLS.

---

## 4. Step-by-Step Implementation Plan

### Step 1: Project Scaffold, Env Config & `libsignal_protocol_dart` Cross-Platform Smoke Test
- **Goal**: Initialize the Flutter project (Android + Web), wire `.env` loading (`flutter_dotenv` / `--dart-define`), and verify `libsignal_protocol_dart` compiles and executes X3DH + Double Ratchet round-trip encryption on both **Android** and **Web**.
- **Deliverables**: `pubspec.yaml`, `.env.example`, `lib/core/config/env.dart`, `test/crypto/signal_roundtrip_test.dart`, minimal smoke UI screen showing `"Signal round-trip OK"`.
- **Verification**: Run `flutter test`, `flutter run -d chrome`, and `flutter run -d <android>` and confirm identical round-trip verification passes on both platforms.

### Step 2: Supabase Project Setup, Auth & Base RLS Migrations
- **Goal**: Configure Supabase Auth (Email/Password or Magic Link) and create `0001_profiles_and_devices.sql` (profiles + RLS) along with Flutter auth screens and session persistence.
- **Deliverables**: `supabase/migrations/0001_profiles_and_devices.sql`, `lib/core/supabase/supabase_client.dart`, `lib/features/auth/*`.
- **Verification**: Sign up two test users on Web & Android; verify RLS blocks cross-user profile edits and allows authenticated profile lookup.

### Step 3: On-Device Encrypted Signal Store (Android + Web) & Device Key Registration
- **Goal**: Implement platform-isolated `SecureSignalStore` (Android Keystore + local store; Web WebCrypto + IndexedDB) without `dart:io` leaking into Web builds, plus `0002_prekeys_and_claim_rpc.sql` for public key registration and atomic one-time prekey claiming.
- **Deliverables**: `lib/features/crypto/data/storage/*`, `lib/features/devices/*`, `supabase/migrations/0002_prekeys_and_claim_rpc.sql`.
- **Verification**: Register User A on Android and User B on Web; inspect Postgres tables to verify only **public** keys are stored, private keys remain on-device across app/browser restarts, and `claim_prekey_bundle` consumes each one-time prekey at most once.

### Step 4: 1-to-1 Conversations & E2EE Real-Time Messaging
- **Goal**: Implement `0003_conversations_and_messages.sql`, `SignalProtocolService` (X3DH session establishment, Double Ratchet encrypt/decrypt, multi-device fan-out), and Supabase Realtime subscriptions on `message_ciphertexts`.
- **Deliverables**: `supabase/migrations/0003_conversations_and_messages.sql`, `lib/features/conversations/*`, `lib/features/chat/*`.
- **Verification**: Send messages live between Android (User A) and Web (User B); inspect `message_ciphertexts` in Postgres to confirm only Base64 Signal ciphertext is stored and both clients decrypt in real time.

### Step 5: Encrypted Media Attachments (Client-Side AEAD + Private Storage RLS)
- **Goal**: Implement `0004_encrypted_attachments_and_storage_rls.sql`. Before upload, generate a random 256-bit AES-GCM file key + nonce on the client, encrypt file bytes locally, upload ciphertext `.bin` to `chat-media`, and send the file key + nonce + SHA-256 + `storage_path` **inside** the Signal E2EE message payload.
- **Deliverables**: `supabase/migrations/0004_encrypted_attachments_and_storage_rls.sql`, `lib/features/crypto/data/attachment_crypto_service.dart`, `lib/features/media/*`.
- **Verification**: Send an image from Android to Web; download the raw `.bin` directly from Supabase Storage dashboard to confirm it is unreadable ciphertext, while User B's app decrypts and renders it; confirm non-members get `403` from Storage RLS.

### Step 6: Group E2EE Messaging (Sender Keys & Re-Keying on Member Removal)
- **Goal**: Support multi-member conversations using `libsignal_protocol_dart` Sender Keys (distributing `SenderKeyDistributionMessage` over pairwise 1-to-1 Signal sessions) and rotating Sender Keys whenever a member is removed or leaves so removed users cannot decrypt future messages.
- **Deliverables**: Group creation/member management in `lib/features/conversations/*` and Sender Key group encrypt/decrypt in `signal_protocol_service.dart`.
- **Verification**: 3-user group chat across Android + Web; remove 1 user and confirm new messages remain unreadable to the removed user.

### Step 7: Push Notifications via FCM + Supabase Edge Function
- **Goal**: Implement `0005_device_push_tokens_and_realtime.sql` and `supabase/functions/send-push/index.ts`. On new `message_ciphertexts` insert, dispatch an FCM push containing **only** `{ conversation_id, message_id }` (zero plaintext, zero sender-message preview). The client wakes up, pulls ciphertext from Supabase, decrypts locally, and displays the local notification.
- **Deliverables**: `supabase/migrations/0005_device_push_tokens_and_realtime.sql`, `supabase/functions/send-push/index.ts`, `lib/features/notifications/data/fcm_service.dart`, `web/firebase-messaging-sw.js`.
- **Verification**: Background/close Android and Web clients, send a message from the other user, confirm wake-up push arrives without plaintext in FCM logs, and local notification renders after on-device decryption.

### Step 8: Safety Numbers, Key Rotation & Security Audit
- **Goal**: Add Signal Safety Number verification screen (numeric fingerprint + QR comparison), automatic signed pre-key rotation + one-time prekey replenishment when count drops below threshold, and automated RLS/E2EE verification tests.
- **Deliverables**: `lib/features/crypto/presentation/safety_number_screen.dart`, automated test suite & security checklist.
- **Verification**: Compare Safety Numbers across Android and Web devices; simulate prekey depletion and confirm automatic client replenishment; verify all RLS policies and zero-plaintext guarantees.
