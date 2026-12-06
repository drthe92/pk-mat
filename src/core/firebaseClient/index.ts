/**
 * Khởi tạo Firebase client từ biến môi trường VITE_FIREBASE_*.
 *
 * Không hard-code config thật. Project đích `pk-matcauvong-emr` hiện CHƯA
 * sẵn sàng; dev local dùng Firebase Emulator Suite (xem .env.example).
 *
 * App shell chỉ gọi initFirebaseClient() — không đọc/ghi Firestore.
 */

import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  browserLocalPersistence,
  connectAuthEmulator,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  signInAnonymously,
  type Auth,
  type User,
} from 'firebase/auth'
import {
  connectFirestoreEmulator,
  getFirestore,
  type Firestore,
} from 'firebase/firestore'

export interface FirebaseClient {
  app: FirebaseApp
  auth: Auth
  db: Firestore
}

const env = import.meta.env
const useEmulators = env.VITE_USE_EMULATORS === 'true'

function connectionTarget(
  value: string | undefined,
  fallbackHost: string,
  fallbackPort: number,
): { host: string; port: number } {
  const [host, port] = (value ?? '').split(':')
  return {
    host: host || fallbackHost,
    port: Number(port) || fallbackPort,
  }
}

let client: FirebaseClient | null = null
let initialized = false

export function isFirebaseConfigured(): boolean {
  if (useEmulators) return true
  return Boolean(
    env.VITE_FIREBASE_API_KEY &&
      env.VITE_FIREBASE_AUTH_DOMAIN &&
      env.VITE_FIREBASE_PROJECT_ID &&
      env.VITE_FIREBASE_APP_ID,
  )
}

/**
 * Khởi tạo một lần. Trả về null nếu chưa có config và không bật Emulator,
 * để app shell vẫn render được (chỉ hiện cảnh báo).
 */
export function initFirebaseClient(): FirebaseClient | null {
  if (initialized) return client
  initialized = true

  if (!isFirebaseConfigured()) {
    console.warn(
      '[firebaseClient] Thiếu VITE_FIREBASE_* và chưa bật Emulator — ' +
        'app shell vẫn chạy nhưng mọi thao tác dữ liệu sẽ không hoạt động.',
    )
    return null
  }

  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY || 'demo-api-key',
    authDomain:
      env.VITE_FIREBASE_AUTH_DOMAIN || 'localhost',
    projectId: env.VITE_FIREBASE_PROJECT_ID || 'demo-pk-mat',
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID || 'demo-app-id',
  })

  // ONLINE-ONLY (user chốt 6/12/2026): không bật Firestore offline persistence.
  // Mọi đọc/ghi đi thẳng server; mất mạng là dừng thao tác.
  const db = getFirestore(app)

  // Phiên staff bền qua reload bằng IndexedDB + localStorage của trình duyệt.
  // (Không phải cache dữ liệu Firestore; chỉ là nơi lưu token đăng nhập.)
  let auth: Auth
  try {
    auth = initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    })
  } catch {
    auth = getAuth(app)
  }

  if (env.DEV && useEmulators) {
    const authTarget = connectionTarget(
      env.VITE_FIREBASE_AUTH_EMULATOR_HOST,
      '127.0.0.1',
      9099,
    )
    const firestoreTarget = connectionTarget(
      env.VITE_FIRESTORE_EMULATOR_HOST,
      '127.0.0.1',
      8080,
    )

    connectAuthEmulator(auth, `http://${authTarget.host}:${authTarget.port}`, {
      disableWarnings: true,
    })
    connectFirestoreEmulator(db, firestoreTarget.host, firestoreTarget.port)
  }

  client = { app, auth, db }
  return client
}

/** Dùng khi chắc chắn đã có config (repositories, guards...). */
export function getFirebaseClient(): FirebaseClient {
  const instance = client ?? initFirebaseClient()
  if (!instance) {
    throw new Error(
      'Firebase chưa được cấu hình. Tạo .env.local từ .env.example hoặc bật Emulator.',
    )
  }
  return instance
}

/**
 * Đảm bảo có phiên Anonymous Auth (khách đặt lịch không cần tài khoản).
 * Nếu đã đăng nhập (kể cả staff) thì giữ nguyên phiên hiện tại.
 */
export async function ensureAnonymousAuth(): Promise<User> {
  const { auth } = getFirebaseClient()
  if (auth.currentUser) return auth.currentUser

  const credential = await signInAnonymously(auth)
  return credential.user
}
