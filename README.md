# 자재수령대기 번호표 키오스크 PWA 설정 가이드

## 1. 파일 구성
- `index.html`: 메인 키오스크, 현황판, 그룹 응대, 개인설정, 전체설정 SPA 화면
- `style.css`: 키오스크·태블릿·모바일 반응형 스타일
- `firebase-config.js`: Firebase 프로젝트 설정, FCM VAPID 키, 컬렉션명, 5분 타이머 상수
- `app.js`: ES 모듈 기반 상태 관리, Firestore 실시간 `onSnapshot` 동기화, 트랜잭션 중복 응대 방지, 5분 경과 타임스탬프 판정
- `service-worker.js`: PWA 오프라인 캐시 및 표준 Web Push 수신
- `firebase-messaging-sw.js`: FCM 백그라운드 푸시 수신
- `manifest.json`: 스마트폰 홈 화면 추가(PWA) 메타데이터

## 2. Firebase 콘솔 설정 절차
1. **프로젝트 생성**: [Firebase Console](https://console.firebase.google.com/)에서 새 프로젝트를 생성합니다.
2. **웹 앱 등록**: 프로젝트 설정 > 일반 > 내 앱에서 웹(`</>`) 앱을 등록하고 `firebaseConfig` 값을 복사해 `firebase-config.js`와 `firebase-messaging-sw.js`에 입력합니다.
3. **Cloud Firestore 활성화**:
   - 빌드 > Firestore Database > 데이터베이스 만들기(프로덕션 또는 테스트 모드)를 선택합니다.
   - 보안 규칙 예시 (로그인 없이 키오스크 공용 사용 시):
     ```
     rules_version = '2';
     service cloud.firestore {
       match /databases/{database}/documents {
         match /{collection}/{docId} {
           allow read, write: if collection in ['kiosk_tickets', 'kiosk_groups', 'kiosk_settings', 'kiosk_staff', 'kiosk_push_tokens'];
         }
       }
     }
     ```
4. **Cloud Messaging (Web Push) 설정**:
   - 프로젝트 설정 > 클라우드 메시징 > 웹 구성 > **웹 푸시 인증서**에서 키 쌍을 생성하고 공개 키를 `firebase-config.js`의 `FCM_VAPID_KEY`에 입력합니다.
   - 앱에서 알림 ON 시 발급되는 토큰은 `kiosk_push_tokens` 컬렉션에 자동 저장됩니다. (백그라운드 푸시 발송은 Firebase Cloud Functions 또는 외부 발송 트리거에서 해당 토큰으로 전송하면 됩니다.)
5. **HTTPS 호스팅**:
   - Service Worker와 Web Push는 `https://` 환경(또는 `localhost`)에서만 동작합니다. Firebase Hosting, Netlify, Vercel 등에 정적 파일 그대로 배포하세요.
6. **iOS Safari 홈 화면 추가**:
   - iOS 16.4 이상에서 Safari 하단 **공유(□↑) → 홈 화면에 추가**로 설치 후 실행해야 백그라운드 푸시 알림을 받을 수 있습니다.
