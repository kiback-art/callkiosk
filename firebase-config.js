/**
 * ============================================================================
 * Firebase 및 Web Push(FCM) 설정 파일
 * ============================================================================
 * 아래 설정값을 Firebase 콘솔(프로젝트 설정 > 일반 / 클라우드 메시징)에서
 * 발급받은 실제 값으로 교체하세요.
 *
 * [주의] apiKey가 기본값("YOUR_API_KEY")인 상태에서는 로컬 데모 모드로 동작하며,
 * 실제 값을 입력하면 즉시 Firestore 실시간 동기화 및 FCM 푸시 모드로 전환됩니다.
 */
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBP9jky_uvmb1n0fvDqi2uu0d3kgZFuoQU",
  authDomain: "call-1f556.firebaseapp.com",
  projectId: "call-1f556",
  storageBucket: "call-1f556.firebasestorage.app",
  messagingSenderId: "609144928174",
  appId: "1:609144928174:web:df7f8775adb54039a6fa3f",
  measurementId: "G-VRR6LLX2RE"
};

/**
 * Firebase 콘솔 > 프로젝트 설정 > 클라우드 메시징 > 웹 푸시 인증서에서
 * 생성한 VAPID 공개 키를 입력하세요.
 */
export const FCM_VAPID_KEY = "BC8gcePQhlQKx7A6UBm-IZI4AI_HQiVI5Ym4RHKwdaS_LXhDlYMTXDey_cn7_65KgEjNzPS3hqd0Mlue0wh6tK0";

/**
 * Firestore 컬렉션 이름 설정 (필요 시 변경 가능)
 */
export const COLLECTIONS = {
  TICKETS: "kiosk_tickets",
  GROUPS: "kiosk_groups",
  SETTINGS: "kiosk_settings",
  STAFF: "kiosk_staff",
  PUSH_TOKENS: "kiosk_push_tokens"
};

/**
 * 시간 기준 상수 (밀리초) - 타임스탬프 기반 판정용
 */
export const TIMING = {
  DELAY_ALERT_MS: 5 * 60 * 1000,   // 대기중 5분 경과 시 지연 알림
  AUTO_COMPLETE_MS: 5 * 60 * 1000 // 접수중 5분 경과 시 자동 완료
};

/**
 * 전체설정 접근 비밀번호
 */
export const ADMIN_PASSWORD = "thdrlqor";
