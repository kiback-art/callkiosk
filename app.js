import {
  FIREBASE_CONFIG,
  FCM_VAPID_KEY,
  COLLECTIONS,
  TIMING
} from "./firebase-config.js";

/* ============================================================================
 * 기본 초기 데이터 (최초 실행 또는 로컬 데모 모드용)
 * ============================================================================ */
const APP_VERSION = "v47";
const ADMIN_EMAIL = "ki3so1@naver.com";

const DEFAULT_GROUPS = [
  { id: "grp_mech", name: "기계자재팀", staffIds: ["stf_1"] },
  { id: "grp_elec", name: "전기자재팀", staffIds: ["stf_2"] },
  { id: "grp_gen", name: "일반소모품팀", staffIds: ["stf_3"] }
];

const DEFAULT_STAFF = [
  { id: "stf_1", name: "김민수", role: "기계불출 담당", phone: "010-2345-6789" },
  { id: "stf_2", name: "이서연", role: "전기불출 담당", phone: "010-3456-7890" },
  { id: "stf_3", name: "박지훈", role: "소모품 담당", phone: "010-4567-8901" }
];

const DEFAULT_SETTINGS = {
  dashboardTitle: "실시간 현황판",
  dashboardTitleScale: 100,
  dashboardTitleScaleFullscreen: 100,
  promptTitleScale: 100,
  promptTitleScaleFullscreen: 100,
  dashboardSubtitle: "호출 번호와 담당자 연락처를 확인하세요.",
  assignButtonEnabled: false,
  autoCompleteOnNext: true,
  workingListEnabled: true,
  promptTitle: "수령하실 자재 구분을 선택하세요",
  promptSubtitle: "버튼을 누르면 대기 번호표가 즉시 발급됩니다.",
  phoneHintText: "전화번호 입력시 빠른 출고가 가능합니다",
  quantityOptions: ["1개", "2개", "3개", "5개", "10개 이상"],
  waitingLabel: "대기중",
  activeLabel: "접수중",
  buttonCount: 4,
  gridCols: 2,
  gridColsFullscreen: 2,
  buttonSize: "lg",
  buttonShape: "rounded",
  tenkeySize: "md",
  historyLimit: 20,
  autoCompleteMinutes: 5,
  alertSound: "chime",
  alertVolume: 100,
  pauseModeEnabled: false,
  pauseScheduleEnabled: false,
  pauseStartTime: "12:00",
  pauseEndTime: "13:00",
  pauseNoticeText: "현재 자재 불출 일시중지 시간입니다. 운영 시간 이후 다시 요청해 주세요.",
  defaultBg: "#1e3a8a",
  defaultText: "#ffffff",
  workStatusOptions: [
    { id: "ws_1", label: "정리작업", mode: "duration", autoReleaseMinutes: 60, fixedStart: "08:00", fixedEnd: "17:00" },
    { id: "ws_2", label: "재고실사", mode: "duration", autoReleaseMinutes: 120, fixedStart: "08:00", fixedEnd: "17:00" },
    { id: "ws_3", label: "외근·입고", mode: "manual", autoReleaseMinutes: 0, fixedStart: "08:00", fixedEnd: "17:00" },
    { id: "ws_4", label: "휴가", mode: "fixed", autoReleaseMinutes: 0, fixedStart: "08:00", fixedEnd: "17:00" }
  ],
  buttons: [
    { id: "btn_1", label: "기계 · 배관 자재", groupId: "grp_mech", urgentGroupId: "grp_mech", bg: "#1e3a8a", color: "#ffffff" },
    { id: "btn_2", label: "전기 · 계장 자재", groupId: "grp_elec", bg: "#0f766e", urgentGroupId: "grp_elec", color: "#ffffff" },
    { id: "btn_3", label: "안전 · 일반 소모품", groupId: "grp_gen", urgentGroupId: "grp_gen", bg: "#b45309", color: "#ffffff" },
    { id: "btn_4", label: "중량물 · 지게차 불출", groupId: "grp_mech", urgentGroupId: "grp_mech", bg: "#be123c", color: "#ffffff" }
  ]
};

const STORAGE_KEYS = {
  PERSONAL: "kiosk_personal_v1",
  NOTIFY: "kiosk_notify_on_v1",
  DEMO_STATE: "kiosk_demo_state_v1",
  IOS_BANNER_DISMISSED: "kiosk_ios_banner_dismissed_v1",
  DEVICE_ID: "kiosk_device_id_v1",
  PUSH_SYNC_SIG: "kiosk_push_sync_sig_v1",
  SENT_ALERTS: "kiosk_sent_alerts_v1",
  CACHED_SETTINGS: "kiosk_cached_settings_v1"
};

let settingsLoadedFromServerOrCache = false;
let groupsLoadedFromServer = false;

/* ============================================================================
 * 앱 상태
 * ============================================================================ */
function getOrCreateDeviceId() {
  let id = safeStorageGet(STORAGE_KEYS.DEVICE_ID, null);
  if (!id) {
    id = `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    safeStorageSet(STORAGE_KEYS.DEVICE_ID, id);
  }
  return id;
}

const MY_DEVICE_ID = getOrCreateDeviceId();

const state = {
  isFirebase: Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.apiKey !== "YOUR_API_KEY"),
  currentView: "main",
  selectedGroupId: "all",
  adminUnlocked: false,
  isKioskFullscreen: false,
  isDashboardFullscreen: false,
  pendingPasswordAction: null,
  notifyEnabled: false,
  fcmToken: null,
  personal: {
    name: "",
    role: "",
    phone: "",
    startView: "main",
    soundEnabled: true
  },
  groups: [],
  staff: [],
  settings: structuredClone(DEFAULT_SETTINGS),
  tickets: [],
  historyTickets: [],
  historyLoaded: false
};

function getSentAlertMap() {
  const raw = safeStorageGet(STORAGE_KEYS.SENT_ALERTS, {});
  return raw && typeof raw === "object" ? raw : {};
}

function hasAlertedKey(key) {
  const map = getSentAlertMap();
  return Boolean(map[key]);
}

function markAlertedKey(key) {
  const map = getSentAlertMap();
  const now = Date.now();
  // 48시간 지난 기록은 자동 정리
  for (const [k, ts] of Object.entries(map)) {
    if (now - Number(ts) > 48 * 60 * 60 * 1000) delete map[k];
  }
  map[key] = now;
  safeStorageSet(STORAGE_KEYS.SENT_ALERTS, map);
}
const knownWaitingRoutes = new Map();
let initialSnapshotDone = false;
let fb = null; // Firebase SDK 참조 객체
let syncChannel = null;

/* ============================================================================
 * 유틸리티
 * ============================================================================ */
function safeStorageGet(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw !== null ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeStorageSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore storage quota errors */
  }
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatElapsed(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

let loadingOverlayTimer = null;

function showLoadingOverlay(message = "서버 연결 및 목록 불러오는 중...", timeoutMs = 4500, notifyOnTimeout = true) {
  const el = document.getElementById("appLoadingOverlay");
  const txt = document.getElementById("loadingOverlayText");
  if (!el) return;
  if (txt) txt.textContent = message;
  el.classList.remove("hidden");
  if (loadingOverlayTimer) clearTimeout(loadingOverlayTimer);
  loadingOverlayTimer = setTimeout(() => {
    hideLoadingOverlay();
    if (notifyOnTimeout) {
      showToast("서버 연결이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.", "warn");
    }
  }, timeoutMs);
}

function hideLoadingOverlay() {
  if (loadingOverlayTimer) {
    clearTimeout(loadingOverlayTimer);
    loadingOverlayTimer = null;
  }
  const el = document.getElementById("appLoadingOverlay");
  if (el) el.classList.add("hidden");
}

function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

let sharedAudioCtx = null;

function getAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playToneSequence(ctx, notes, wave = "sine", peakGain = 0.12) {
  let offset = 0;
  for (const [freq, dur, gap = 0.04] of notes) {
    const start = ctx.currentTime + offset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(peakGain, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
    offset += dur + gap;
  }
}

function playAlertTone(isUrgent = false, soundTypeOverride = null, volumeOverride = null) {
  if (!soundTypeOverride && state.personal.soundEnabled === false) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const kind = soundTypeOverride || state.settings.alertSound || "chime";
    const volPct = Math.max(100, Math.min(300, Number(volumeOverride ?? state.settings.alertVolume) || 100));
    const gain = Math.min(0.9, (isUrgent ? 0.16 : 0.12) * (volPct / 100));
    if (kind === "bell") {
      playToneSequence(ctx, isUrgent ? [[880, 0.18], [659, 0.22], [880, 0.22]] : [[784, 0.2], [587, 0.3]], "triangle", gain);
    } else if (kind === "beep") {
      playToneSequence(ctx, isUrgent ? [[988, 0.12], [988, 0.12], [988, 0.16]] : [[880, 0.12], [880, 0.14]], "square", gain * 0.65);
    } else if (kind === "pulse") {
      playToneSequence(ctx, isUrgent ? [[587, 0.1], [784, 0.1], [1046, 0.22]] : [[523, 0.11], [659, 0.11], [784, 0.2]], "sine", gain);
    } else if (kind === "siren") {
      playToneSequence(ctx, isUrgent ? [[880, 0.14, 0.02], [660, 0.14, 0.02], [880, 0.16, 0.02], [660, 0.16]] : [[880, 0.15, 0.02], [660, 0.18]], "sawtooth", gain * 0.6);
    } else {
      playToneSequence(ctx, isUrgent ? [[784, 0.15], [1046, 0.22], [1046, 0.22]] : [[660, 0.16], [880, 0.26]], "sine", gain);
    }
  } catch {
    /* audio blocked before user gesture */
  }
}

async function dispatchLocalOrPushNotification(title, body, tag = "kiosk") {
  if (!state.notifyEnabled) return;
  playAlertTone(tag.includes("delay"));
  showToast(`${title}: ${body}`, tag.includes("delay") ? "danger" : "warn");

  if ("Notification" in window && Notification.permission === "granted") {
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.showNotification(title, {
            body,
            tag,
            renotify: tag.startsWith("delay-") || tag.startsWith("tr-"),
            vibrate: [200, 100, 200]
          });
          return;
        }
      }
      new Notification(title, { body, tag });
    } catch {
      /* fallback already shown via toast */
    }
  }
}

/* ============================================================================
 * 데이터 계층 (Firebase Firestore vs 로컬 데모 모드)
 * ============================================================================ */
let initDataLayerPromise = null;
const pendingTicketActions = new Set();
let isIssuingTicket = false;
let requestModalIssued = true;
let currentRequestModalToken = "";
let lastTicketRefreshAt = 0;

function sortStaffList(list) {
  return [...list].sort((a, b) => {
    const ao = Number.isFinite(Number(a.sortOrder)) ? Number(a.sortOrder) : 9999;
    const bo = Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : 9999;
    if (ao !== bo) return ao - bo;
    return String(a.name || "").localeCompare(String(b.name || ""), "ko");
  });
}

async function initDataLayer() {
  if (initDataLayerPromise) return initDataLayerPromise;
  initDataLayerPromise = (async () => {
    if (state.isFirebase) {
      try {
        const [appMod, fsMod, msgMod, authMod] = await Promise.all([
          import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),
          import("https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js"),
          import("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js"),
          import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js")
        ]);
        const app = appMod.initializeApp(FIREBASE_CONFIG);
        let db;
        try {
          db = fsMod.initializeFirestore(app, {
            experimentalAutoDetectLongPolling: true
          });
        } catch {
          db = fsMod.getFirestore(app);
        }
        const auth = authMod.getAuth(app);
        fb = { ...fsMod, ...msgMod, ...authMod, app, db, auth };

        subscribeFirebaseRealtime();
        return;
      } catch (err) {
        console.error("Firebase 초기화 실패, 로컬 데모 모드로 전환:", err);
        state.isFirebase = false;
        showToast("Firebase 연결 실패로 로컬 데모 모드로 동작합니다.", "warn");
      }
    }

    initDemoMode();
  })();
  return initDataLayerPromise;
}

async function ensureFirebaseReady() {
  if (!state.isFirebase) return false;
  if (!fb) {
    await initDataLayer();
  }
  if (!state.isFirebase || !fb) return false;
  if (fb.enableNetwork && (!initialSnapshotDone || navigator.onLine === false)) {
    await Promise.race([
      fb.enableNetwork(fb.db).catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 2000))
    ]);
  }
  return true;
}

async function refreshActiveTicketsNow(force = false) {
  if (!state.isFirebase || !fb) return;
  const now = Date.now();
  if (!force && now - lastTicketRefreshAt < 2000) return;
  lastTicketRefreshAt = now;
  try {
    if (fb.enableNetwork && (!initialSnapshotDone || navigator.onLine === false)) {
      await Promise.race([
        fb.enableNetwork(fb.db).catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 1500))
      ]);
    }
    const q = fb.query(
      fb.collection(fb.db, COLLECTIONS.TICKETS),
      fb.where("status", "in", ["대기중", "접수중"])
    );
    const snap = await fb.getDocs(q);
    const nextTickets = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    handleTicketNotifications(nextTickets);
    state.tickets = nextTickets;
    initialSnapshotDone = true;
    renderAll();
  } catch (err) {
    console.warn("티켓 즉시 새로고침 실패:", err);
  }
}

let seededCheckDone = { settings: false, groups: false, staff: false };
const connHealth = { fromCache: false, hasError: false, lastServerSyncAt: 0 };

function updateConnectionHeartbeat() {
  const el = document.getElementById("fsHeartbeat");
  const textEl = document.getElementById("fsHeartbeatText");
  if (!el || !textEl) return;
  if (!state.isKioskFullscreen && !state.isDashboardFullscreen) return;

  if (!navigator.onLine || connHealth.hasError) {
    el.dataset.state = "offline";
    textEl.textContent = "연결 끊김";
  } else if (connHealth.fromCache) {
    el.dataset.state = "reconnecting";
    textEl.textContent = "재연결 중";
  } else {
    el.dataset.state = "online";
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    textEl.textContent = `${hh}:${mm}:${ss}`;
  }
}

function subscribeFirebaseRealtime() {
  fb.onSnapshot(fb.doc(fb.db, COLLECTIONS.SETTINGS, "main_config"), (snap) => {
    if (snap.exists()) {
      state.settings = { ...DEFAULT_SETTINGS, ...snap.data() };
      settingsLoadedFromServerOrCache = true;
      safeStorageSet(STORAGE_KEYS.CACHED_SETTINGS, state.settings);
      renderAll();
    } else if (!seededCheckDone.settings) {
      seededCheckDone.settings = true;
      settingsLoadedFromServerOrCache = true;
      fb.setDoc(fb.doc(fb.db, COLLECTIONS.SETTINGS, "main_config"), DEFAULT_SETTINGS).catch(() => {});
      renderAll();
    }
  }, (err) => console.warn("설정 구독 오류:", err));

  fb.onSnapshot(fb.collection(fb.db, COLLECTIONS.GROUPS), (snap) => {
    if (snap.empty && !seededCheckDone.groups) {
      seededCheckDone.groups = true;
      DEFAULT_GROUPS.forEach((g) => fb.setDoc(fb.doc(fb.db, COLLECTIONS.GROUPS, g.id), g).catch(() => {}));
      return;
    }
    state.groups = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    groupsLoadedFromServer = true;
    if (state.selectedGroupId !== "all" && !state.groups.some((g) => g.id === state.selectedGroupId)) {
      state.selectedGroupId = "all";
    }
    if (state.notifyEnabled && state.fcmToken) {
      syncPushTokenMetadata();
    }
    renderAll();
  }, (err) => console.warn("그룹 구독 오류:", err));

  fb.onSnapshot(fb.collection(fb.db, COLLECTIONS.STAFF), (snap) => {
    if (snap.empty && !seededCheckDone.staff) {
      seededCheckDone.staff = true;
      DEFAULT_STAFF.forEach((s) => fb.setDoc(fb.doc(fb.db, COLLECTIONS.STAFF, s.id), s).catch(() => {}));
      return;
    }
    state.staff = sortStaffList(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    if (state.notifyEnabled && state.fcmToken && groupsLoadedFromServer) {
      syncPushTokenMetadata();
    }
    renderAll();
  }, (err) => console.warn("담당자 구독 오류:", err));

  const q = fb.query(
    fb.collection(fb.db, COLLECTIONS.TICKETS),
    fb.where("status", "in", ["대기중", "접수중"])
  );
  fb.onSnapshot(q, (snap) => {
    connHealth.fromCache = Boolean(snap.metadata && snap.metadata.fromCache);
    connHealth.hasError = false;
    if (!connHealth.fromCache) connHealth.lastServerSyncAt = Date.now();
    const nextTickets = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    handleTicketNotifications(nextTickets);
    state.tickets = nextTickets;
    initialSnapshotDone = true;
    hideLoadingOverlay();
    renderAll();
    updateConnectionHeartbeat();
  }, (err) => {
    console.warn("티켓 구독 오류:", err);
    connHealth.hasError = true;
    updateConnectionHeartbeat();
    hideLoadingOverlay();
  });
}

function initDemoMode() {
  settingsLoadedFromServerOrCache = true;
  hideLoadingOverlay();
  const saved = safeStorageGet(STORAGE_KEYS.DEMO_STATE, null);
  if (saved) {
    state.groups = saved.groups || structuredClone(DEFAULT_GROUPS);
    state.staff = sortStaffList(saved.staff || structuredClone(DEFAULT_STAFF));
    state.settings = { ...DEFAULT_SETTINGS, ...(saved.settings || {}) };
    state.tickets = saved.tickets || [];
  } else {
    state.groups = structuredClone(DEFAULT_GROUPS);
    state.staff = structuredClone(DEFAULT_STAFF);
    state.settings = structuredClone(DEFAULT_SETTINGS);
    state.tickets = [];
    persistDemoState();
  }

  state.tickets.forEach((t) => {
    if (t.status === "대기중") knownWaitingRoutes.set(t.id, `${t.groupId}|${t.buttonId}`);
  });
  initialSnapshotDone = true;
  renderAll();

  if ("BroadcastChannel" in window) {
    syncChannel = new BroadcastChannel("material_kiosk_sync");
    syncChannel.onmessage = (ev) => {
      if (ev.data?.type === "SYNC_STATE") {
        const incoming = ev.data.payload;
        handleTicketNotifications(incoming.tickets || []);
        state.groups = incoming.groups;
        state.staff = incoming.staff;
        state.settings = incoming.settings;
        state.tickets = incoming.tickets;
        renderAll();
      }
    };
  }
}

function persistDemoState() {
  const payload = {
    groups: state.groups,
    staff: state.staff,
    settings: state.settings,
    tickets: state.tickets
  };
  safeStorageSet(STORAGE_KEYS.DEMO_STATE, payload);
  if (syncChannel) {
    syncChannel.postMessage({ type: "SYNC_STATE", payload });
  }
}

function getAssignedGroupIdsForCurrentWorker() {
  let myStaffId = state.personal.staffId || "";
  if (!myStaffId && state.personal.name) {
    const matched = state.staff.find((s) => s.name === state.personal.name);
    if (matched) myStaffId = matched.id;
  }
  if (!myStaffId) return [];
  return state.groups
    .filter((g) => (g.staffIds || []).includes(myStaffId))
    .map((g) => g.id);
}

function isCurrentWorkerAssignedToGroup(groupId) {
  return getAssignedGroupIdsForCurrentWorker().includes(groupId);
}

function getNotificationTitle(isUrgent) {
  return isUrgent ? "🚜 [출고] 자재수령대기 알림" : "자재수령대기 알림";
}

function handleTicketNotifications(nextTickets) {
  const myStaffId = (state.personal.staffId || "").trim();
  const myName = (state.personal.name || "").trim();
  for (const t of nextTickets) {
    if (t.status === "접수중" && t.assignedByName && initialSnapshotDone && state.notifyEnabled) {
      const isMe = (myStaffId && t.responderStaffId === myStaffId)
        || (myName && (t.responderName || "").trim() === myName);
      if (isMe) {
        const assignKey = `assign-${t.id}`;
        if (!hasAlertedKey(assignKey)) {
          markAlertedKey(assignKey);
          const urgentTag = t.isUrgent ? "🚜 [출고] " : "";
          dispatchLocalOrPushNotification(
            "🎯 [지정] 자재수령 요청",
            `${urgentTag}${t.ticketNumber} · ${t.buttonName} (수량: ${t.quantity}) / 지정자: ${t.assignedByName}`,
            assignKey
          );
        }
      }
      continue;
    }
    if (t.status !== "대기중") continue;
    const routeKey = `${t.groupId}|${t.buttonId}`;
    const prevRoute = knownWaitingRoutes.get(t.id);
    if (prevRoute === routeKey) continue;
    const isTransfer = prevRoute !== undefined || Boolean(t.transferredFromButtonName);
    knownWaitingRoutes.set(t.id, routeKey);
    if (!initialSnapshotDone) continue;

    const assigned = isCurrentWorkerAssignedToGroup(t.groupId);
    if (assigned && state.notifyEnabled) {
      const title = getNotificationTitle(Boolean(t.isUrgent));
      const urgentPrefix = t.isUrgent ? "🚜 [출고] " : "";
      const body = isTransfer
        ? `${urgentPrefix}[이관] ${t.ticketNumber} · ${t.buttonName} (수량: ${t.quantity})`
        : `${urgentPrefix}${t.ticketNumber} · ${t.buttonName} (수량: ${t.quantity})`;
      const alertKey = isTransfer
        ? `tr-${t.id}-${t.transferredAt || t.buttonId}`
        : `new-${t.id}`;

      if (!hasAlertedKey(alertKey)) {
        markAlertedKey(alertKey);
        dispatchLocalOrPushNotification(title, body, alertKey);
      }
    } else if (state.currentView === "main") {
      playAlertTone(Boolean(t.isUrgent));
    }
  }
}

/* ============================================================================
 * 티켓 CRUD & 트랜잭션 로직
 * ============================================================================ */
function generateNextTicketNumber() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const startOfDay = today.getTime();
  const todayCount = state.tickets.filter((t) => t.createdAt >= startOfDay).length;
  return `A-${String(todayCount + 1).padStart(3, "0")}`;
}

async function allocateFirebaseTicketNumber() {
  const todayStr = toLocalDateStr();
  const counterRef = fb.doc(fb.db, COLLECTIONS.SETTINGS, "daily_counter");
  const nextSeq = await fb.runTransaction(fb.db, async (tx) => {
    const snap = await tx.get(counterRef);
    const data = snap.exists() ? snap.data() : null;
    const seq = data && data.date === todayStr ? (Number(data.seq) || 0) + 1 : 1;
    tx.set(counterRef, { date: todayStr, seq });
    return seq;
  });
  return `A-${String(nextSeq).padStart(3, "0")}`;
}

async function createTicket({ buttonId, quantity, phone, isUrgent = false, ticketId: fixedTicketId = "" }) {
  const btn = state.settings.buttons.find((b) => b.id === buttonId);
  if (!btn) return null;

  const targetGroupId = isUrgent ? (btn.urgentGroupId || btn.groupId) : btn.groupId;
  const ticketId = fixedTicketId || `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = Date.now();
  const baseTicket = {
    id: ticketId,
    buttonId: btn.id,
    buttonName: btn.label,
    groupId: targetGroupId,
    quantity: String(quantity || "").trim() || "1개",
    phone: (phone || "").trim(),
    isUrgent: Boolean(isUrgent),
    status: "대기중",
    responderName: "",
    createdAt: now,
    acceptedAt: null,
    completedAt: null
  };

  let ticket;
  if (state.isFirebase && fb) {
    const todayStr = toLocalDateStr();
    const counterRef = fb.doc(fb.db, COLLECTIONS.SETTINGS, "daily_counter");
    const ticketRef = fb.doc(fb.db, COLLECTIONS.TICKETS, ticketId);
    ticket = await fb.runTransaction(fb.db, async (tx) => {
      const existingSnap = await tx.get(ticketRef);
      if (existingSnap.exists()) {
        return { id: existingSnap.id, ...existingSnap.data() };
      }
      const counterSnap = await tx.get(counterRef);
      const data = counterSnap.exists() ? counterSnap.data() : null;
      const nextSeq = data && data.date === todayStr ? (Number(data.seq) || 0) + 1 : 1;
      const ticketNumber = `A-${String(nextSeq).padStart(3, "0")}`;
      const newTicket = { ...baseTicket, ticketNumber };
      tx.set(counterRef, { date: todayStr, seq: nextSeq });
      tx.set(ticketRef, newTicket);
      return newTicket;
    });
  } else {
    ticket = { ...baseTicket, ticketNumber: generateNextTicketNumber() };
    state.tickets.unshift(ticket);
    knownWaitingRoutes.set(ticketId, `${ticket.groupId}|${ticket.buttonId}`);
    persistDemoState();
    if (state.notifyEnabled && isCurrentWorkerAssignedToGroup(ticket.groupId)) {
      const alertKey = `new-${ticket.id}`;
      if (!hasAlertedKey(alertKey)) {
        markAlertedKey(alertKey);
        dispatchLocalOrPushNotification(
          getNotificationTitle(Boolean(ticket.isUrgent)),
          `${ticket.ticketNumber} · ${ticket.buttonName} (수량: ${ticket.quantity})`,
          alertKey
        );
      }
    } else if (state.currentView === "main") {
      playAlertTone(Boolean(ticket.isUrgent));
    }
    renderAll();
  }
  return ticket;
}

async function respondToTicket(ticketId) {
  const responderName = state.personal.name.trim();
  if (!state.personal.locked || !responderName) {
    showToast("개인설정에서 담당자 등록을 먼저 확정한 후 응대할 수 있습니다.", "warn");
    switchView("personal");
    return;
  }

  if (pendingTicketActions.has(ticketId)) return;
  pendingTicketActions.add(ticketId);
  let slowTimer = null;
  try {
    if (state.isFirebase) {
      if (!fb || !initialSnapshotDone) {
        showLoadingOverlay("서버 연결 및 처리 중...", 4500, true);
      } else {
        slowTimer = setTimeout(() => showLoadingOverlay("처리 중입니다...", 4500, false), 1500);
      }
      const ready = await ensureFirebaseReady();
      if (!ready) {
        if (slowTimer) clearTimeout(slowTimer);
        hideLoadingOverlay();
        showToast("서버에 연결 중입니다. 잠시 후 다시 눌러주세요.", "warn");
        return;
      }
    }

    const now = Date.now();

    if (state.isFirebase && fb) {
    try {
      // 트랜잭션으로 중복 응대 원천 차단 (기존 접수중 건은 화면/CSV에서 자동 완료 처리되어 DB 쓰기 생략)
      await fb.runTransaction(fb.db, async (tx) => {
        const ref = fb.doc(fb.db, COLLECTIONS.TICKETS, ticketId);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error("요청 건을 찾을 수 없습니다.");
        const data = snap.data();
        if (data.status !== "대기중") {
          throw new Error(`이미 '${data.status}' 상태입니다. (응대자: ${data.responderName || "-"})`);
        }
        const responderStaff = state.staff.find((s) => (s.name || "").trim() === responderName);
        const responderPhone = (responderStaff?.phone || state.personal.phone || "").trim();
        tx.update(ref, {
          status: "접수중",
          responderName,
          responderPhone,
          acceptedAt: now
        });
      });
      showToast("응대 접수가 완료되었습니다.", "success");
    } catch (err) {
      showToast(err.message || "중복 응대 불가", "danger");
    }
    return;
  }

  // 데모 모드 처리
  const target = state.tickets.find((t) => t.id === ticketId);
  if (!target || target.status !== "대기중") {
    showToast("이미 다른 담당자가 응대 중인 건입니다.", "danger");
    return;
  }
  const demoResponderStaff = state.staff.find((s) => (s.name || "").trim() === responderName);
  target.status = "접수중";
  target.responderName = responderName;
  target.responderPhone = (demoResponderStaff?.phone || state.personal.phone || "").trim();
  target.acceptedAt = now;
  persistDemoState();
  renderAll();
  showToast(`${target.ticketNumber} 응대 시작 (${responderName})`, "success");
  } finally {
    if (slowTimer) clearTimeout(slowTimer);
    if (initialSnapshotDone || !state.isFirebase) hideLoadingOverlay();
    pendingTicketActions.delete(ticketId);
  }
}

async function assignTicket(ticketId, targetStaffId) {
  const assignerName = (state.personal.name || "").trim();
  if (!state.personal.locked || !assignerName) {
    showToast("개인설정에서 담당자 등록을 먼저 확정한 후 지정할 수 있습니다.", "warn");
    switchView("personal");
    return;
  }
  const targetStaff = state.staff.find((s) => s.id === targetStaffId);
  if (!targetStaff) {
    showToast("지정할 담당자를 찾을 수 없습니다.", "warn");
    return;
  }

  if (pendingTicketActions.has(ticketId)) return;
  pendingTicketActions.add(ticketId);
  let slowTimer = null;
  try {
    if (state.isFirebase) {
      if (!fb || !initialSnapshotDone) {
        showLoadingOverlay("서버 연결 및 처리 중...", 4500, true);
      } else {
        slowTimer = setTimeout(() => showLoadingOverlay("처리 중입니다...", 4500, false), 1500);
      }
      const ready = await ensureFirebaseReady();
      if (!ready) {
        if (slowTimer) clearTimeout(slowTimer);
        hideLoadingOverlay();
        showToast("서버에 연결 중입니다. 잠시 후 다시 눌러주세요.", "warn");
        return;
      }
    }

    const now = Date.now();
    if (state.isFirebase && fb) {
      try {
        await fb.runTransaction(fb.db, async (tx) => {
          const ref = fb.doc(fb.db, COLLECTIONS.TICKETS, ticketId);
          const snap = await tx.get(ref);
          if (!snap.exists()) throw new Error("요청 건을 찾을 수 없습니다.");
          const data = snap.data();
          if (data.status !== "대기중") {
            throw new Error(`이미 '${data.status}' 상태입니다. (응대자: ${data.responderName || "-"})`);
          }
          tx.update(ref, {
            status: "접수중",
            responderStaffId: targetStaff.id,
            responderName: targetStaff.name,
            responderPhone: (targetStaff.phone || "").trim(),
            acceptedAt: now,
            assignedByName: assignerName
          });
        });
        showToast(`${targetStaff.name} 님에게 지정되었습니다.`, "success");
      } catch (err) {
        showToast(err.message || "담당자 지정에 실패했습니다.", "danger");
      }
      return;
    }

    const target = state.tickets.find((t) => t.id === ticketId);
    if (!target || target.status !== "대기중") {
      showToast("대기중인 요청만 지정할 수 있습니다.", "danger");
      return;
    }
    target.status = "접수중";
    target.responderStaffId = targetStaff.id;
    target.responderName = targetStaff.name;
    target.responderPhone = (targetStaff.phone || "").trim();
    target.acceptedAt = now;
    target.assignedByName = assignerName;
    persistDemoState();
    renderAll();
    showToast(`${target.ticketNumber} → ${targetStaff.name} 지정 완료`, "success");
  } finally {
    if (slowTimer) clearTimeout(slowTimer);
    if (initialSnapshotDone || !state.isFirebase) hideLoadingOverlay();
    pendingTicketActions.delete(ticketId);
  }
}

async function transferTicket(ticketId, targetButtonId) {
  const targetBtn = state.settings.buttons.find((b) => b.id === targetButtonId);
  if (!targetBtn) {
    showToast("이관할 버튼을 찾을 수 없습니다.", "warn");
    return;
  }
  if (pendingTicketActions.has(ticketId)) return;
  pendingTicketActions.add(ticketId);
  let slowTimer = null;
  try {
    if (state.isFirebase) {
      if (!fb || !initialSnapshotDone) {
        showLoadingOverlay("서버 연결 및 처리 중...", 4500, true);
      } else {
        slowTimer = setTimeout(() => showLoadingOverlay("처리 중입니다...", 4500, false), 1500);
      }
      const ready = await ensureFirebaseReady();
      if (!ready) {
        if (slowTimer) clearTimeout(slowTimer);
        hideLoadingOverlay();
        showToast("서버에 연결 중입니다. 잠시 후 다시 눌러주세요.", "warn");
        return;
      }
    }

    const now = Date.now();

    if (state.isFirebase && fb) {
    try {
      await fb.runTransaction(fb.db, async (tx) => {
        const ref = fb.doc(fb.db, COLLECTIONS.TICKETS, ticketId);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error("요청 건을 찾을 수 없습니다.");
        const data = snap.data();
        if (data.status !== "대기중") {
          throw new Error(`이미 '${data.status}' 상태여서 이관할 수 없습니다.`);
        }
        if (data.buttonId === targetBtn.id) {
          throw new Error("현재와 동일한 버튼으로는 이관할 수 없습니다.");
        }
        const nextGroupId = data.isUrgent ? (targetBtn.urgentGroupId || targetBtn.groupId) : targetBtn.groupId;
        tx.update(ref, {
          buttonId: targetBtn.id,
          buttonName: targetBtn.label,
          groupId: nextGroupId,
          transferredAt: now,
          transferredFromButtonName: data.buttonName || ""
        });
      });
      showToast(`'${targetBtn.label}'(으)로 이관되었습니다.`, "success");
    } catch (err) {
      showToast(err.message || "이관에 실패했습니다.", "danger");
    }
    return;
  }

  const target = state.tickets.find((t) => t.id === ticketId);
  if (!target || target.status !== "대기중") {
    showToast("대기중인 요청만 이관할 수 있습니다.", "danger");
    return;
  }
  if (target.buttonId === targetBtn.id) {
    showToast("현재와 동일한 버튼으로는 이관할 수 없습니다.", "warn");
    return;
  }
  const prevBtnName = target.buttonName || "";
  target.buttonId = targetBtn.id;
  target.buttonName = targetBtn.label;
  target.groupId = target.isUrgent ? (targetBtn.urgentGroupId || targetBtn.groupId) : targetBtn.groupId;
  target.transferredAt = now;
  target.transferredFromButtonName = prevBtnName;
  knownWaitingRoutes.set(target.id, `${target.groupId}|${target.buttonId}`);
  persistDemoState();
  if (state.notifyEnabled && isCurrentWorkerAssignedToGroup(target.groupId)) {
    const alertKey = `tr-${target.id}-${target.transferredAt || target.buttonId}`;
    if (!hasAlertedKey(alertKey)) {
      markAlertedKey(alertKey);
      dispatchLocalOrPushNotification(
        getNotificationTitle(Boolean(target.isUrgent)),
        `[이관] ${target.ticketNumber} · ${target.buttonName} (수량: ${target.quantity})`,
        alertKey
      );
    }
  }
  renderAll();
  showToast(`'${targetBtn.label}'(으)로 이관되었습니다.`, "success");
  } finally {
    if (slowTimer) clearTimeout(slowTimer);
    if (initialSnapshotDone || !state.isFirebase) hideLoadingOverlay();
    pendingTicketActions.delete(ticketId);
  }
}

async function updateTicketStatus(ticketId, nextStatus) {
  if (pendingTicketActions.has(ticketId)) return;
  pendingTicketActions.add(ticketId);
  let slowTimer = null;
  try {
    if (state.isFirebase) {
      if (!fb || !initialSnapshotDone) {
        showLoadingOverlay("서버 연결 및 처리 중...", 4500, true);
      } else {
        slowTimer = setTimeout(() => showLoadingOverlay("처리 중입니다...", 4500, false), 1500);
      }
      const ready = await ensureFirebaseReady();
      if (!ready) {
        if (slowTimer) clearTimeout(slowTimer);
        hideLoadingOverlay();
        showToast("서버에 연결 중입니다. 잠시 후 다시 눌러주세요.", "warn");
        return;
      }
    }

    const now = Date.now();
    if (state.isFirebase && fb) {
      await fb.updateDoc(fb.doc(fb.db, COLLECTIONS.TICKETS, ticketId), {
        status: nextStatus,
        completedAt: now
      });
    } else {
      const target = state.tickets.find((t) => t.id === ticketId);
      if (target) {
        target.status = nextStatus;
        target.completedAt = now;
        persistDemoState();
        renderAll();
      }
    }
    showToast(`상태가 '${nextStatus}'(으)로 변경되었습니다.`, "info");
  } catch (err) {
    console.error("티켓 상태 변경 오류:", err);
    showToast(err.message || "상태 변경에 실패했습니다. 네트워크를 확인해주세요.", "danger");
  } finally {
    if (slowTimer) clearTimeout(slowTimer);
    if (initialSnapshotDone || !state.isFirebase) hideLoadingOverlay();
    pendingTicketActions.delete(ticketId);
  }
}

/* ============================================================================
 * 5분 타임스탬프 기반 감시 루프 (지연 알림 + 접수중 자동 완료)
 * ============================================================================ */
const dashboardDelayStepMap = new Map();
function startTimestampWatcher() {
  setInterval(async () => {
    const now = Date.now();
    let demoChanged = false;
    let delayStepChanged = false;
    const activeWaitingIds = new Set();

    for (const t of state.tickets) {
      if (t.status === "대기중") {
        activeWaitingIds.add(t.id);
        const elapsedMin = Math.floor((now - t.createdAt) / 60000);
        const currentStep = elapsedMin >= 15 ? 15 : elapsedMin >= 10 ? 10 : elapsedMin >= 5 ? 5 : 0;
        let dispatchedSoundThisStep = false;

        for (const step of [5, 10, 15]) {
          const delayKey = `delay-${t.id}-${step}`;
          if (t[`delaySent${step}`]) {
            markAlertedKey(delayKey);
            continue;
          }
          if (elapsedMin >= step) {
            if (!hasAlertedKey(delayKey)) {
              markAlertedKey(delayKey);
              if (state.notifyEnabled && isCurrentWorkerAssignedToGroup(t.groupId)) {
                if (step === currentStep) dispatchedSoundThisStep = true;
                dispatchLocalOrPushNotification(
                  getNotificationTitle(Boolean(t.isUrgent)),
                  `${t.isUrgent ? "🚜 [출고] " : ""}[지연 ${step}분 경과] ${t.ticketNumber} · ${t.buttonName} 대기 중입니다.`,
                  delayKey
                );
              }
            }
          }
        }

        // 실시간 현황판(대기중 리스트) 5·10·15분 구간 진입 시 소리만 1회 재생
        if (!dashboardDelayStepMap.has(t.id)) {
          dashboardDelayStepMap.set(t.id, currentStep);
        } else {
          const prevStep = dashboardDelayStepMap.get(t.id);
          if (currentStep > prevStep) {
            dashboardDelayStepMap.set(t.id, currentStep);
            delayStepChanged = true;
            if (state.currentView === "main" && !dispatchedSoundThisStep) {
              playAlertTone(true);
            }
          }
        }
      }
    }

    for (const id of dashboardDelayStepMap.keys()) {
      if (!activeWaitingIds.has(id)) dashboardDelayStepMap.delete(id);
    }

    const resolvedActiveKey = getResolvedTickets(state.tickets, now)
      .filter((t) => t.status === "접수중")
      .map((t) => t.id)
      .join(",");
    const pauseState = isKioskPausedNow();
    const pauseKey = `${pauseState.paused}|${pauseState.scheduleLabel}|${pauseState.notice}`;
    const workingActiveKey = getActiveWorkingStaff(now)
      .map((s) => `${s.id}:${s.workStatus}:${s.workStatusStartedAt}`)
      .join(",");
    const workingExpiredChanged = window.__lastWorkingActiveKey !== undefined && window.__lastWorkingActiveKey !== workingActiveKey;
    window.__lastWorkingActiveKey = workingActiveKey;
    const activeExpiredChanged = (lastResolvedActiveKey !== null && lastResolvedActiveKey !== resolvedActiveKey) || workingExpiredChanged;

    if (demoChanged) {
      persistDemoState();
      renderAll();
    } else if (activeExpiredChanged || delayStepChanged) {
      renderMainView();
      renderGroupView();
    } else {
      if (lastPauseCheckState !== null && lastPauseCheckState !== pauseKey) {
        renderMainView();
      }
      refreshLiveTimersOnly();
    }
    lastPauseCheckState = pauseKey;
    lastResolvedActiveKey = resolvedActiveKey;
  }, 1000);
}

function parseTimeToMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function isKioskPausedNow() {
  const cfg = state.settings;
  const notice = (cfg.pauseNoticeText || DEFAULT_SETTINGS.pauseNoticeText).trim();
  if (cfg.pauseModeEnabled) {
    return { paused: true, notice, scheduleLabel: "" };
  }
  if (cfg.pauseScheduleEnabled) {
    const startMin = parseTimeToMinutes(cfg.pauseStartTime);
    const endMin = parseTimeToMinutes(cfg.pauseEndTime);
    if (startMin !== null && endMin !== null && startMin !== endMin) {
      const now = new Date();
      const curMin = now.getHours() * 60 + now.getMinutes();
      const inWindow = startMin < endMin
        ? (curMin >= startMin && curMin < endMin)
        : (curMin >= startMin || curMin < endMin);
      if (inWindow) {
        return {
          paused: true,
          notice,
          scheduleLabel: `${cfg.pauseStartTime} ~ ${cfg.pauseEndTime}`
        };
      }
    }
  }
  return { paused: false, notice, scheduleLabel: "" };
}

let lastPauseCheckState = null;
let lastResolvedActiveKey = null;

function getResolvedTickets(sourceTickets = state.tickets, now = Date.now()) {
  const autoCompleteMs = Math.max(1, Number(state.settings.autoCompleteMinutes) || 5) * 60 * 1000;
  const autoCompleteOnNext = state.settings.autoCompleteOnNext !== false;
  const latestAcceptedByResponder = new Map();

  for (const t of sourceTickets) {
    if (!t.responderName) continue;
    if (t.status !== "접수중" && t.status !== "완료" && t.status !== "취소") continue;
    const acc = t.acceptedAt || t.createdAt;
    const prev = latestAcceptedByResponder.get(t.responderName);
    if (!prev || acc > prev.acc) {
      latestAcceptedByResponder.set(t.responderName, { id: t.id, acc });
    }
  }

  return sourceTickets.map((t) => {
    if (t.status !== "접수중") return t;
    const acc = t.acceptedAt || t.createdAt;
    const expireAt = acc + autoCompleteMs;
    const latestForWorker = t.responderName ? latestAcceptedByResponder.get(t.responderName) : null;
    const superseded = autoCompleteOnNext && latestForWorker && latestForWorker.id !== t.id && latestForWorker.acc > acc;
    const timedOut = now - acc >= autoCompleteMs;

    if (superseded || timedOut) {
      let completedAt = expireAt;
      if (superseded && latestForWorker.acc < completedAt) {
        completedAt = latestForWorker.acc;
      }
      if (!timedOut && superseded) {
        completedAt = latestForWorker.acc;
      }
      return { ...t, status: "완료", completedAt };
    }
    return t;
  });
}

function refreshLiveTimersOnly() {
  const now = Date.now();
  document.querySelectorAll("[data-timer-ts]").forEach((el) => {
    const ts = Number(el.dataset.timerTs);
    if (ts) el.textContent = formatElapsed(now - ts);
  });
  updateConnectionHeartbeat();
}

/* ============================================================================
 * PWA Service Worker & FCM 웹 푸시
 * ============================================================================ */
let mainSwRegistration = null;

async function registerServiceWorkers() {
  if (!("serviceWorker" in navigator)) return;
  try {
    mainSwRegistration = await navigator.serviceWorker.register("./service-worker.js", { scope: "./" });
    // 기존 분리 스코프(./fcm-scope/) 워커가 남아 있으면 정리해 단일 스코프로 통일
    const regs = await navigator.serviceWorker.getRegistrations();
    for (const reg of regs) {
      if (reg.scope && reg.scope.includes("/fcm-scope")) {
        reg.unregister().catch(() => {});
      }
    }
  } catch (err) {
    console.warn("Service Worker 등록 생략/실패:", err);
  }
}

async function syncPushTokenMetadata() {
  if (!state.isFirebase || !fb || !state.fcmToken) return;
  if (!groupsLoadedFromServer) return;
  const assignedGroupIds = getAssignedGroupIdsForCurrentWorker();
  const sig = JSON.stringify({
    token: state.fcmToken,
    staffId: state.personal.staffId || "",
    workerName: state.personal.name || "미설정",
    groups: assignedGroupIds.slice().sort()
  });
  if (safeStorageGet(STORAGE_KEYS.PUSH_SYNC_SIG, "") === sig) return;
  try {
    await fb.setDoc(fb.doc(fb.db, COLLECTIONS.PUSH_TOKENS, state.fcmToken), {
      token: state.fcmToken,
      staffId: state.personal.staffId || "",
      workerName: state.personal.name || "미설정",
      assignedGroupIds,
      updatedAt: Date.now(),
      userAgent: navigator.userAgent.slice(0, 120)
    });
    safeStorageSet(STORAGE_KEYS.PUSH_SYNC_SIG, sig);
  } catch (err) {
    console.warn("FCM 토큰 메타데이터 동기화 실패:", err);
  }
}

async function enableWebPush() {
  if (!("Notification" in window)) {
    showToast("이 브라우저는 웹 알림을 지원하지 않습니다.", "warn");
    return false;
  }

  let perm = Notification.permission;
  if (perm === "default") {
    perm = await Notification.requestPermission();
  }

  updatePushGuideLabels();

  if (perm !== "granted") {
    showToast("알림 권한이 허용되지 않았습니다. 브라우저 설정을 확인하세요.", "danger");
    return false;
  }

  if (state.isFirebase && fb && FCM_VAPID_KEY && FCM_VAPID_KEY !== "YOUR_VAPID_KEY") {
    try {
      const messaging = fb.getMessaging(fb.app);
      if (!mainSwRegistration) {
        mainSwRegistration = await navigator.serviceWorker.register("./service-worker.js", { scope: "./" });
      }
      const readyReg = await navigator.serviceWorker.ready;
      const token = await fb.getToken(messaging, {
        vapidKey: FCM_VAPID_KEY,
        serviceWorkerRegistration: readyReg
      });
      if (token) {
        state.fcmToken = token;
        await syncPushTokenMetadata();
        fb.onMessage(messaging, (payload) => {
          if (!state.notifyEnabled) return;
          const data = payload.data || {};
          const title = data.title || payload.notification?.title || "";
          const body = data.body || payload.notification?.body || "";
          const tag = data.tag || `fcm-${Date.now()}`;
          if (title && !hasAlertedKey(tag)) {
            markAlertedKey(tag);
            dispatchLocalOrPushNotification(title, body, tag);
          }
        });
      }
    } catch (err) {
      console.warn("FCM 토큰 발급 실패:", err);
    }
  }
  updatePushGuideLabels();
  return true;
}

function checkIosInstallBanner() {
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const dismissed = safeStorageGet(STORAGE_KEYS.IOS_BANNER_DISMISSED, false);
  const banner = document.getElementById("iosInstallBanner");
  if (isIos && !isStandalone && !dismissed) {
    banner.classList.remove("hidden");
  } else {
    banner.classList.add("hidden");
  }
}

function updatePushGuideLabels() {
  const permEl = document.getElementById("permissionStateLabel");
  const tokenEl = document.getElementById("fcmTokenStateLabel");
  if (permEl) {
    permEl.textContent = "Notification" in window ? Notification.permission : "미지원";
  }
  if (tokenEl) {
    tokenEl.textContent = state.fcmToken
      ? `등록 완료 (${state.fcmToken.slice(0, 14)}...)`
      : state.isFirebase
        ? "미등록 (알림 ON 시 자동 발급)"
        : "로컬 데모 모드 (브라우저/인앱 알림 동작)";
  }
}

/* ============================================================================
 * 렌더링 함수
 * ============================================================================ */
function renderAll() {
  renderHeaderAndNav();
  renderMainView();
  renderGroupView();
  renderPersonalView();
  if (state.adminUnlocked) {
    renderAdminView();
  }
}

function renderPersonalView() {
  const sel = document.getElementById("personalNameSelect");
  const lockNotice = document.getElementById("personalLockNotice");
  if (!sel) return;

  // 현재 기기에 이미 점유된 담당자가 있는지 확인 (서버 기준 + 로컬 저장 기준)
  const myClaimedStaff = state.staff.find((s) => s.claimedByDeviceId === MY_DEVICE_ID);
  if (myClaimedStaff) {
    state.personal.staffId = myClaimedStaff.id;
    state.personal.name = myClaimedStaff.name;
    state.personal.role = myClaimedStaff.role || "";
    state.personal.phone = myClaimedStaff.phone || "";
    state.personal.locked = true;
    safeStorageSet(STORAGE_KEYS.PERSONAL, state.personal);
  } else if (state.personal.locked && state.personal.staffId) {
    // 관리자가 잠금을 해제했는지 확인
    const stillExists = state.staff.find((s) => s.id === state.personal.staffId);
    if (stillExists && !stillExists.claimedByDeviceId) {
      state.personal.locked = false;
      state.personal.staffId = "";
      state.personal.name = "";
      state.personal.role = "";
      state.personal.phone = "";
      safeStorageSet(STORAGE_KEYS.PERSONAL, state.personal);
    }
  }

  const currentId = state.personal.staffId || "";
  sel.innerHTML = [
    `<option value="">전체설정에 등록된 담당자를 선택하세요</option>`,
    ...state.staff.map((s) => {
      const claimedByOther = s.claimedByDeviceId && s.claimedByDeviceId !== MY_DEVICE_ID;
      const isSelected = s.id === currentId || (!currentId && s.name === state.personal.name);
      const label = claimedByOther ? `${s.name} (다른 기기 사용 중)` : s.name;
      return `<option value="${escapeHtml(s.id)}" ${isSelected ? "selected" : ""} ${claimedByOther ? "disabled" : ""}>${escapeHtml(label)}</option>`;
    })
  ].join("");

  const isLocked = Boolean(myClaimedStaff || state.personal.locked);
  sel.disabled = isLocked;
  if (lockNotice) lockNotice.classList.toggle("hidden", !isLocked);

  const matched = state.staff.find((s) => s.id === sel.value);
  if (matched) {
    document.getElementById("personalRole").value = matched.role || "";
    document.getElementById("personalPhone").value = matched.phone || "";
  } else {
    document.getElementById("personalRole").value = "";
    document.getElementById("personalPhone").value = "";
  }

  const wsSel = document.getElementById("personalWorkStatusSelect");
  const wsCurrentEl = document.getElementById("personalWorkStatusCurrent");
  if (wsSel) {
    const opts = getWorkStatusOptions();
    const myStaff = state.staff.find((s) => s.id === (state.personal.staffId || ""))
      || state.staff.find((s) => s.name === (state.personal.name || ""));
    const nowTs = Date.now();
    const isWorkingNow = isStaffWorkingNow(myStaff, nowTs);
    const activeOptId = isWorkingNow ? (myStaff.workStatusOptionId || "") : "";
    wsSel.innerHTML = [
      `<option value="">없음 (해제)</option>`,
      ...opts.map((opt) => {
        const timeLabel = opt.mode === "fixed"
          ? `${opt.fixedStart}~${opt.fixedEnd}`
          : opt.mode === "duration"
            ? `${opt.autoReleaseMinutes}분`
            : "수동 해제";
        const selected = isWorkingNow && (opt.id === activeOptId || opt.label === myStaff.workStatus);
        return `<option value="${escapeHtml(opt.id)}" ${selected ? "selected" : ""}>${escapeHtml(opt.label)} (${timeLabel})</option>`;
      })
    ].join("");
    wsSel.disabled = !isLocked;
    const wsEndEl = document.getElementById("personalWorkEndTime");
    if (wsEndEl) {
      wsEndEl.disabled = !isLocked;
      if (isWorkingNow && myStaff.workStatusMode === "manual" && myStaff.workStatusEndAt) {
        wsEndEl.value = formatHHMM(Number(myStaff.workStatusEndAt));
      } else if (!isWorkingNow) {
        wsEndEl.value = "";
      }
    }
    updatePersonalWorkEndTimeVisibility();
    const wsSubmit = document.querySelector('#personalWorkStatusForm button[type="submit"]');
    if (wsSubmit) wsSubmit.disabled = !isLocked;
    if (wsCurrentEl) {
      if (!isLocked) {
        wsCurrentEl.textContent = "아래에서 담당자 등록을 먼저 확정하면 작업 상태를 변경할 수 있습니다.";
      } else if (isWorkingNow) {
        wsCurrentEl.textContent = `현재 적용 중: ${myStaff.workStatus} (${getStaffWorkTimeDisplay(myStaff)})`;
      } else {
        wsCurrentEl.textContent = "현재 적용 중인 작업 상태가 없습니다.";
      }
    }
  }

  const soundSel = document.getElementById("personalSoundEnabled");
  if (soundSel) {
    soundSel.value = state.personal.soundEnabled === false ? "off" : "on";
  }
}

function renderHeaderAndNav() {
  const workerBadge = document.getElementById("workerBadge");
  workerBadge.textContent = state.personal.name
    ? `담당자: ${state.personal.name}${state.personal.role ? ` (${state.personal.role})` : ""}`
    : "담당자: 미설정";

  const toggle = document.getElementById("globalNotifyToggle");
  if (toggle) toggle.checked = state.notifyEnabled;

  const waitingTotal = state.tickets.filter((t) => t.status === "대기중").length;
  const navBadge = document.getElementById("navWaitingBadge");
  if (waitingTotal > 0) {
    navBadge.textContent = waitingTotal;
    navBadge.classList.remove("hidden");
  } else {
    navBadge.classList.add("hidden");
  }
}

function formatHHMM(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function getNormalizedWorkStatusMode(opt) {
  if (!opt) return "manual";
  if (opt.mode === "fixed" || opt.mode === "manual" || opt.mode === "duration") return opt.mode;
  return (Number(opt.autoReleaseMinutes) || 0) > 0 ? "duration" : "manual";
}

function parseTimeOnDate(timeStr, baseDate = new Date()) {
  const m = String(timeStr || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const d = new Date(baseDate.getTime());
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d.getTime();
}

function getWorkStatusOptions() {
  const list = Array.isArray(state.settings.workStatusOptions)
    ? state.settings.workStatusOptions
    : DEFAULT_SETTINGS.workStatusOptions;
  return list
    .filter((opt) => opt && String(opt.label || "").trim())
    .map((opt) => ({
      ...opt,
      mode: getNormalizedWorkStatusMode(opt),
      autoReleaseMinutes: Math.max(0, Number(opt.autoReleaseMinutes) || 0),
      fixedStart: opt.fixedStart || "08:00",
      fixedEnd: opt.fixedEnd || "17:00"
    }));
}

function isStaffWorkingNow(s, now = Date.now()) {
  if (!s || !(s.workStatus || "").trim() || !s.workStatusStartedAt) return false;
  if (s.workStatusEndAt) {
    return now < Number(s.workStatusEndAt);
  }
  const min = Number(s.workStatusAutoReleaseMin) || 0;
  if (min > 0 && now - s.workStatusStartedAt >= min * 60000) return false;
  return true;
}

function getStaffWorkTimeDisplay(s) {
  if (s.workStatusMode === "fixed" && s.workStatusStartLabel && s.workStatusEndLabel) {
    return `${s.workStatusStartLabel} ~ ${s.workStatusEndLabel}`;
  }
  const startText = formatHHMM(s.workStatusStartedAt);
  if (s.workStatusEndAt) {
    return `${startText} ~ ${formatHHMM(Number(s.workStatusEndAt))}`;
  }
  const min = Number(s.workStatusAutoReleaseMin) || 0;
  const endText = min > 0 ? formatHHMM(s.workStatusStartedAt + min * 60000) : "미정";
  return `${startText} ~ ${endText}`;
}

function getActiveWorkingStaff(now = Date.now()) {
  return state.staff
    .filter((s) => isStaffWorkingNow(s, now))
    .sort((a, b) => (a.workStatusStartedAt || 0) - (b.workStatusStartedAt || 0));
}

function renderWorkingList(now = Date.now()) {
  const listEl = document.getElementById("mainWorkingList");
  const badgeEl = document.getElementById("workingCountBadge");
  const panelEl = document.getElementById("mainWorkingPanel") || listEl?.closest(".dash-working-panel");
  const isEnabled = state.settings.workingListEnabled !== false;
  if (panelEl) panelEl.classList.toggle("hidden", !isEnabled);
  if (!isEnabled || !listEl) return;
  const working = getActiveWorkingStaff(now);
  if (badgeEl) badgeEl.textContent = String(working.length);
  listEl.innerHTML = working.length
    ? working
        .map((s) => `
          <li class="working-card">
            <div class="working-card-top">
              <span class="working-worker-name">${escapeHtml(s.name)}</span>
              <span class="working-label">${escapeHtml(s.workStatus)}</span>
            </div>
            <div class="working-time">${escapeHtml(getStaffWorkTimeDisplay(s))}</div>
          </li>`)
        .join("")
    : `<li class="empty-state">현재 작업중인 담당자가 없습니다.</li>`;
}

function updatePersonalWorkEndTimeVisibility() {
  const wsSel = document.getElementById("personalWorkStatusSelect");
  const wrap = document.getElementById("personalWorkEndTimeWrap");
  if (!wsSel || !wrap) return;
  const opt = wsSel.value ? getWorkStatusOptions().find((o) => o.id === wsSel.value) : null;
  const isManual = Boolean(opt && opt.mode === "manual");
  wrap.classList.toggle("hidden", !isManual);
}

function buildAdminWorkStatusRowHtml(opt = {}) {
  const mode = getNormalizedWorkStatusMode(opt);
  const label = escapeHtml(opt.label || "");
  const min = Math.max(0, Number(opt.autoReleaseMinutes) || 0);
  const fixedStart = escapeHtml(opt.fixedStart || "08:00");
  const fixedEnd = escapeHtml(opt.fixedEnd || "17:00");
  const detailHtml = mode === "fixed"
    ? `<input type="time" class="cfg-ws-fixed-start" value="${fixedStart}" title="고정 시작시간" /><span>~</span><input type="time" class="cfg-ws-fixed-end" value="${fixedEnd}" title="고정 종료시간" />`
    : mode === "duration"
      ? `<input type="number" class="cfg-ws-min" min="5" max="1440" step="5" value="${min > 0 ? min : 60}" title="자동 해제 시간(분)" /><span class="ws-mode-note">분 후 자동 해제</span>`
      : `<span class="ws-mode-note">개인이 종료시간 직접 입력 (미입력 시 미정)</span>`;
  return `
    <div class="admin-work-status-row" data-ws-id="${escapeHtml(opt.id || `ws_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`)}">
      <input type="text" class="cfg-ws-label" value="${label}" placeholder="예: 정리작업, 휴가" />
      <select class="cfg-ws-mode">
        <option value="duration" ${mode === "duration" ? "selected" : ""}>자동해제(분)</option>
        <option value="manual" ${mode === "manual" ? "selected" : ""}>수동해제</option>
        <option value="fixed" ${mode === "fixed" ? "selected" : ""}>고정시간</option>
      </select>
      <div class="ws-mode-detail">${detailHtml}</div>
      <button type="button" class="btn-danger-sm" data-remove-ws>삭제</button>
    </div>`;
}

function renderMainView() {
  const cfg = state.settings;
  const promptTitleEl = document.getElementById("kioskPromptTitle");
  promptTitleEl.textContent = cfg.promptTitle;
  const rawPromptScale = state.isKioskFullscreen
    ? (cfg.promptTitleScaleFullscreen ?? cfg.promptTitleScale)
    : cfg.promptTitleScale;
  const promptScale = Math.max(100, Math.min(200, Number(rawPromptScale) || 100));
  promptTitleEl.style.fontSize = `${(1.15 * (promptScale / 100)).toFixed(3)}rem`;
  document.getElementById("kioskPromptSubtitle").textContent = cfg.promptSubtitle || "버튼을 누르면 대기 번호표가 즉시 발급됩니다.";
  const dashTitleEl = document.getElementById("dashboardTitle");
  dashTitleEl.textContent = cfg.dashboardTitle;
  const rawDashScale = state.isKioskFullscreen
    ? (cfg.dashboardTitleScaleFullscreen ?? cfg.dashboardTitleScale)
    : cfg.dashboardTitleScale;
  const dashScale = Math.max(100, Math.min(200, Number(rawDashScale) || 100));
  dashTitleEl.style.fontSize = `${(1.15 * (dashScale / 100)).toFixed(3)}rem`;
  const dashSubEl = document.getElementById("dashboardSubtitle");
  if (dashSubEl) dashSubEl.textContent = (cfg.dashboardSubtitle || "").trim();
  document.getElementById("labelWaitingCount").textContent = cfg.waitingLabel;
  document.getElementById("labelActiveCount").textContent = cfg.activeLabel;
  document.getElementById("labelWaitingList").textContent = `${cfg.waitingLabel} 리스트`;
  document.getElementById("labelActiveList").textContent = `${cfg.activeLabel} 리스트`;

  const pauseStatus = isKioskPausedNow();
  const pauseBanner = document.getElementById("kioskPauseBanner");
  const pauseMsg = document.getElementById("kioskPauseMessage");
  if (pauseBanner && pauseMsg) {
    pauseBanner.classList.toggle("hidden", !pauseStatus.paused);
    pauseMsg.textContent = pauseStatus.scheduleLabel
      ? `${pauseStatus.notice} (${pauseStatus.scheduleLabel})`
      : pauseStatus.notice;
  }

  const grid = document.getElementById("kioskButtonGrid");
  grid.style.visibility = settingsLoadedFromServerOrCache ? "visible" : "hidden";
  const rawGridCols = state.isKioskFullscreen
    ? (cfg.gridColsFullscreen ?? cfg.gridCols)
    : cfg.gridCols;
  grid.style.gridTemplateColumns = `repeat(${Math.max(1, Math.min(6, Number(rawGridCols) || 2))}, minmax(0, 1fr))`;

  const activeButtons = (cfg.buttons || []).slice(0, Number(cfg.buttonCount) || 4);
  grid.innerHTML = activeButtons
    .map((btn) => {
      const bg = btn.bg || cfg.defaultBg;
      const color = btn.color || cfg.defaultText;
      return `
        <button type="button"
          class="kiosk-btn size-${cfg.buttonSize} shape-${cfg.buttonShape} ${pauseStatus.paused ? "paused-disabled" : ""}"
          style="background:${escapeHtml(bg)};color:${escapeHtml(color)};"
          ${pauseStatus.paused ? 'disabled aria-disabled="true"' : ''}
          data-request-btn="${escapeHtml(btn.id)}">
          <span>${escapeHtml(btn.label)}</span>
        </button>
      `;
    })
    .join("");

  const sortUrgentFirst = (a, b, timeKey) => {
    return (a[timeKey] || a.createdAt) - (b[timeKey] || b.createdAt);
  };
  const resolvedTickets = getResolvedTickets();
  const waiting = resolvedTickets.filter((t) => t.status === "대기중").sort((a, b) => sortUrgentFirst(a, b, "createdAt"));
  const active = resolvedTickets.filter((t) => t.status === "접수중").sort((a, b) => sortUrgentFirst(a, b, "acceptedAt"));

  document.getElementById("waitingCountNum").textContent = `${waiting.length}명`;
  document.getElementById("activeCountNum").textContent = `${active.length}명`;

  const now = Date.now();
  const waitListEl = document.getElementById("mainWaitingList");
  waitListEl.innerHTML = waiting.length
    ? waiting
        .map((t) => {
          const elapsedMin = Math.floor((now - t.createdAt) / 60000);
          const delayLabel = elapsedMin >= 15
            ? "15분"
            : elapsedMin >= 10
              ? "10분"
              : elapsedMin >= 5
                ? "5분"
                : "";
          const isDelayed = Boolean(delayLabel);
          let badgeHtml = "";
          if (isDelayed && t.isUrgent) {
            badgeHtml = `<span class="badge-urgent">🚜 / ${delayLabel}</span>`;
          } else if (isDelayed) {
            badgeHtml = `<span class="badge-urgent">${delayLabel}</span>`;
          } else if (t.isUrgent) {
            badgeHtml = `<span class="badge-forklift" title="지게차 필요">🚜</span>`;
          }
          return `
          <li class="ticket-mini-item ${isDelayed ? "urgent" : ""}">
            <span class="ticket-mini-left">${badgeHtml}<span class="ticket-no">${escapeHtml(t.ticketNumber)}</span></span>
            <span class="ticket-mini-center">${escapeHtml(t.buttonName)}</span>
            <span class="ticket-mini-right ticket-qty-autofit">${escapeHtml(t.quantity || "-")}</span>
          </li>`;
        })
        .join("")
    : `<li class="empty-state">대기 중인 요청이 없습니다.</li>`;

  const actListEl = document.getElementById("mainActiveList");
  actListEl.innerHTML = active.length
    ? active
        .map((t) => {
          const cleanResponder = (t.responderName || "").trim();
          const staffMatch = state.staff.find((s) => (s.name || "").trim() === cleanResponder);
          const responderPhone = (staffMatch?.phone || t.responderPhone || "").trim();
          const phoneHtml = responderPhone
            ? `<span class="ticket-mini-phone">${renderPhoneDisplay(responderPhone)}</span>`
            : "";
          return `
          <li class="ticket-mini-item active-item">
            <span class="ticket-mini-left">${t.isUrgent ? `<span class="badge-forklift" title="지게차 필요">🚜</span>` : ""}<span class="ticket-no">${escapeHtml(t.ticketNumber)}</span></span>
            <span class="ticket-mini-center">${escapeHtml(t.buttonName)}</span>
            <span class="ticket-mini-right ticket-mini-responder">
              <strong>${escapeHtml(t.responderName || "담당자")}</strong>
              ${phoneHtml}
            </span>
          </li>`;
        })
        .join("")
    : `<li class="empty-state">접수 중인 요청이 없습니다.</li>`;

  autoFitMiniQtyText();
  renderWorkingList(now);
}

function autoFitMiniQtyText() {
  document.querySelectorAll("#mainWaitingList .ticket-qty-autofit").forEach((el) => {
    const basePx = 13.76; // 0.86rem
    const minPx = 8.5;
    el.style.fontSize = `${basePx}px`;
    if (el.clientWidth <= 0) return;
    let size = basePx;
    while (el.scrollWidth > el.clientWidth && size > minPx) {
      size = Math.max(minPx, size - 0.5);
      el.style.fontSize = `${size}px`;
    }
  });
}

function renderPhoneDisplay(phone) {
  const clean = (phone || "").trim();
  if (!clean) return '<span class="muted">미입력</span>';
  const tel = clean.replace(/[^0-9+*#]/g, "");
  return `<a href="tel:${escapeHtml(tel)}" class="phone-link">${escapeHtml(clean)}</a>`;
}

function renderGroupView() {
  const tabBar = document.getElementById("groupTabBar");
  const resolvedTickets = getResolvedTickets();

  const totalWait = resolvedTickets.filter((t) => t.status === "대기중").length;
  const totalActive = resolvedTickets.filter((t) => t.status === "접수중").length;
  const sortedGroups = state.groups
    .map((g, idx) => {
      const waitCnt = resolvedTickets.filter((t) => t.groupId === g.id && t.status === "대기중").length;
      const activeCnt = resolvedTickets.filter((t) => t.groupId === g.id && t.status === "접수중").length;
      const hasContent = waitCnt > 0 || activeCnt > 0;
      return { g, idx, waitCnt, activeCnt, hasContent };
    })
    .sort((a, b) => {
      if (a.hasContent !== b.hasContent) return a.hasContent ? -1 : 1;
      if (a.hasContent && b.hasContent) {
        const aHasActive = a.activeCnt > 0 ? 1 : 0;
        const bHasActive = b.activeCnt > 0 ? 1 : 0;
        if (aHasActive !== bHasActive) return bHasActive - aHasActive;
        const aTotal = a.waitCnt + a.activeCnt;
        const bTotal = b.waitCnt + b.activeCnt;
        if (aTotal !== bTotal) return bTotal - aTotal;
      }
      return a.idx - b.idx;
    });

  tabBar.innerHTML = [
    `<button type="button" class="group-tab-btn ${state.selectedGroupId === "all" ? "active" : ""}" data-select-group="all">전체 (${totalWait}${totalActive > 0 ? ` · 응대${totalActive}` : ""})</button>`,
    ...sortedGroups.map(({ g, waitCnt, activeCnt }) => {
      const isActive = g.id === state.selectedGroupId;
      const countLabel = activeCnt > 0 ? `${waitCnt} · 응대${activeCnt}` : `${waitCnt}`;
      return `
        <button type="button" class="group-tab-btn ${isActive ? "active" : ""}" data-select-group="${escapeHtml(g.id)}">
          ${escapeHtml(g.name)} (${countLabel})
        </button>
      `;
    })
  ].join("");

  const now = Date.now();
  const groupTickets = state.selectedGroupId === "all"
    ? resolvedTickets
    : resolvedTickets.filter((t) => t.groupId === state.selectedGroupId);
  const sortUrgentFirst = (a, b, timeKey) => {
    return (a[timeKey] || a.createdAt) - (b[timeKey] || b.createdAt);
  };
  const waiting = groupTickets.filter((t) => t.status === "대기중").sort((a, b) => sortUrgentFirst(a, b, "createdAt"));
  const active = groupTickets.filter((t) => t.status === "접수중").sort((a, b) => sortUrgentFirst(a, b, "acceptedAt"));
  const historyLimit = Math.max(1, Number(state.settings.historyLimit) || 20);
  const mergedHistoryMap = new Map();
  for (const t of state.historyTickets) {
    mergedHistoryMap.set(t.id, t);
  }
  for (const t of resolvedTickets) {
    if (t.status === "완료" || t.status === "취소") {
      mergedHistoryMap.set(t.id, t);
    }
  }
  const mergedHistoryAll = [...mergedHistoryMap.values()];
  const scopedHistory = state.selectedGroupId === "all"
    ? mergedHistoryAll
    : mergedHistoryAll.filter((t) => t.groupId === state.selectedGroupId);
  const history = scopedHistory
    .filter((t) => t.status === "완료" || t.status === "취소")
    .sort((a, b) => (b.completedAt || b.createdAt) - (a.completedAt || a.createdAt))
    .slice(0, historyLimit);

  const autoMin = Math.max(1, Number(state.settings.autoCompleteMinutes) || 5);
  const noticeEl = document.getElementById("groupBottomNotice");
  if (noticeEl) {
    noticeEl.textContent = `대기중 5분 경과 시 지연 알림이 울리며, 응대 시 ${autoMin}분 후 또는 다음 응대 시 자동 완료됩니다.`;
  }

  document.getElementById("groupWaitingCount").textContent = waiting.length;
  document.getElementById("groupActiveCount").textContent = active.length;
  document.getElementById("groupHistoryCount").textContent =
    state.isFirebase && !state.historyLoaded && history.length === 0 ? "조회" : history.length;

  document.getElementById("groupWaitingCards").innerHTML = waiting.length
    ? waiting
        .map((t) => {
          const isDelayed = now - t.createdAt >= TIMING.DELAY_ALERT_MS;
          return `
            <div class="ticket-card ${isDelayed ? "delayed" : ""}">
              <div class="ticket-card-top">
                <span class="ticket-no">${t.isUrgent ? `<span class="badge-forklift" title="지게차 필요">🚜</span>` : ""}${escapeHtml(t.ticketNumber)} · ${escapeHtml(t.buttonName)}${t.transferredFromButtonName ? `<span class="badge-transfer">이관됨</span>` : ""}</span>
                <div>
                  ${isDelayed ? `<span class="badge-delay">5분 지연</span>` : ""}
                  <span class="badge-timer" data-timer-ts="${t.createdAt}">${formatElapsed(now - t.createdAt)}</span>
                </div>
              </div>
              <div class="ticket-meta">
                <span>수량: <strong>${escapeHtml(t.quantity)}</strong></span>
                <span>연락처: ${renderPhoneDisplay(t.phone)}</span>
              </div>
              <div class="ticket-actions">
                <button type="button" class="btn-primary" data-respond-id="${escapeHtml(t.id)}">응대</button>
                ${state.settings.assignButtonEnabled ? `<button type="button" class="btn-secondary" data-assign-id="${escapeHtml(t.id)}">지정</button>` : ""}
                <button type="button" class="btn-secondary" data-transfer-id="${escapeHtml(t.id)}">이관</button>
              </div>
            </div>
          `;
        })
        .join("")
    : `<div class="empty-state">대기 중인 요청이 없습니다.</div>`;

  document.getElementById("groupActiveCards").innerHTML = active.length
    ? active
        .map((t) => {
          const baseTs = t.acceptedAt || t.createdAt;
          return `
            <div class="ticket-card">
              <div class="ticket-card-top">
                <span class="ticket-no">${t.isUrgent ? `<span class="badge-forklift" title="지게차 필요">🚜</span>` : ""}${escapeHtml(t.ticketNumber)} · ${escapeHtml(t.buttonName)}</span>
                <span class="badge-timer" data-timer-ts="${baseTs}">${formatElapsed(now - baseTs)}</span>
              </div>
              <div class="ticket-meta ticket-meta-grid">
                <span>응대자: <strong>${escapeHtml(t.responderName)}</strong></span>
                <span>${t.assignedByName ? `지정자: <strong>${escapeHtml(t.assignedByName)}</strong>` : ""}</span>
                <span>수량: <strong>${escapeHtml(t.quantity)}</strong></span>
                <span>연락처: ${renderPhoneDisplay(t.phone)}</span>
              </div>
              <div class="ticket-actions">
                <button type="button" class="btn-success" data-complete-id="${escapeHtml(t.id)}">완료</button>
                <button type="button" class="btn-danger" data-cancel-id="${escapeHtml(t.id)}">취소</button>
              </div>
            </div>
          `;
        })
        .join("")
    : `<div class="empty-state">현재 응대 중인 건이 없습니다.</div>`;

  document.getElementById("groupHistoryCards").innerHTML = history.length
    ? history
        .map(
          (t) => `
          <div class="ticket-card">
            <div class="ticket-card-top">
              <span class="ticket-no">${escapeHtml(t.ticketNumber)} · ${escapeHtml(t.buttonName)}</span>
              <span class="pill">${escapeHtml(t.status)}</span>
            </div>
            <div class="ticket-meta ticket-meta-grid">
              <span>응대자: ${escapeHtml(t.responderName || "-")}</span>
              <span>${t.assignedByName ? `지정자: ${escapeHtml(t.assignedByName)}` : ""}</span>
              <span>수량: ${escapeHtml(t.quantity)}</span>
              <span>연락처: ${renderPhoneDisplay(t.phone)}</span>
            </div>
          </div>
        `
        )
        .join("")
    : `<div class="empty-state">완료/취소 내역이 없습니다.</div>`;
}

function toLocalDateStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function renderAdminView() {
  const cfg = state.settings;
  const startEl = document.getElementById("csvStartDate");
  const endEl = document.getElementById("csvEndDate");
  if (startEl && !startEl.value) startEl.value = toLocalDateStr();
  if (endEl && !endEl.value) endEl.value = toLocalDateStr();
  document.getElementById("cfgDashboardTitle").value = cfg.dashboardTitle;
  const cfgDashScaleEl = document.getElementById("cfgDashboardTitleScale");
  if (cfgDashScaleEl) cfgDashScaleEl.value = String(cfg.dashboardTitleScale || 100);
  const cfgDashScaleFsEl = document.getElementById("cfgDashboardTitleScaleFullscreen");
  if (cfgDashScaleFsEl) cfgDashScaleFsEl.value = String(cfg.dashboardTitleScaleFullscreen ?? cfg.dashboardTitleScale ?? 100);
  const cfgDashSubEl = document.getElementById("cfgDashboardSubtitle");
  if (cfgDashSubEl) cfgDashSubEl.value = cfg.dashboardSubtitle ?? "";
  const cfgAssignEl = document.getElementById("cfgAssignButtonEnabled");
  if (cfgAssignEl) cfgAssignEl.value = cfg.assignButtonEnabled ? "on" : "off";
  const cfgAutoNextEl = document.getElementById("cfgAutoCompleteOnNext");
  if (cfgAutoNextEl) cfgAutoNextEl.value = cfg.autoCompleteOnNext === false ? "off" : "on";
  const cfgWorkingListEl = document.getElementById("cfgWorkingListEnabled");
  if (cfgWorkingListEl) cfgWorkingListEl.value = cfg.workingListEnabled === false ? "off" : "on";
  document.getElementById("cfgPromptTitle").value = cfg.promptTitle;
  const cfgPromptScaleEl = document.getElementById("cfgPromptTitleScale");
  if (cfgPromptScaleEl) cfgPromptScaleEl.value = String(cfg.promptTitleScale || 100);
  const cfgPromptScaleFsEl = document.getElementById("cfgPromptTitleScaleFullscreen");
  if (cfgPromptScaleFsEl) cfgPromptScaleFsEl.value = String(cfg.promptTitleScaleFullscreen ?? cfg.promptTitleScale ?? 100);
  document.getElementById("cfgPromptSubtitle").value = cfg.promptSubtitle || "버튼을 누르면 대기 번호표가 즉시 발급됩니다.";
  document.getElementById("cfgPhoneHintText").value = cfg.phoneHintText || DEFAULT_SETTINGS.phoneHintText;
  document.getElementById("cfgQuantityOptions").value = (cfg.quantityOptions || DEFAULT_SETTINGS.quantityOptions).join(", ");
  document.getElementById("cfgWaitingLabel").value = cfg.waitingLabel;
  document.getElementById("cfgActiveLabel").value = cfg.activeLabel;
  document.getElementById("cfgButtonCount").value = cfg.buttonCount;
  document.getElementById("cfgGridCols").value = String(cfg.gridCols);
  const cfgGridColsFsEl = document.getElementById("cfgGridColsFullscreen");
  if (cfgGridColsFsEl) cfgGridColsFsEl.value = String(cfg.gridColsFullscreen ?? cfg.gridCols ?? 2);
  document.getElementById("cfgButtonSize").value = cfg.buttonSize;
  document.getElementById("cfgButtonShape").value = cfg.buttonShape;
  document.getElementById("cfgDefaultBg").value = cfg.defaultBg;
  document.getElementById("cfgDefaultText").value = cfg.defaultText;
  document.getElementById("cfgTenkeySize").value = cfg.tenkeySize || "md";
  document.getElementById("cfgHistoryLimit").value = cfg.historyLimit ?? 20;
  document.getElementById("cfgAutoCompleteMinutes").value = cfg.autoCompleteMinutes ?? 5;
  document.getElementById("cfgAlertSound").value = cfg.alertSound || "chime";
  const cfgVolEl = document.getElementById("cfgAlertVolume");
  if (cfgVolEl) cfgVolEl.value = String(cfg.alertVolume || 100);
  document.getElementById("cfgPauseModeEnabled").value = cfg.pauseModeEnabled ? "on" : "off";
  document.getElementById("cfgPauseScheduleEnabled").value = cfg.pauseScheduleEnabled ? "on" : "off";
  document.getElementById("cfgPauseStartTime").value = cfg.pauseStartTime || "12:00";
  document.getElementById("cfgPauseEndTime").value = cfg.pauseEndTime || "13:00";
  document.getElementById("cfgPauseNoticeText").value = cfg.pauseNoticeText || DEFAULT_SETTINGS.pauseNoticeText;

  // 버튼 개수에 맞춰 배열 길이 보정
  const count = Math.max(1, Math.min(12, Number(cfg.buttonCount) || 4));
  while (cfg.buttons.length < count) {
    cfg.buttons.push({
      id: `btn_${Date.now()}_${cfg.buttons.length}`,
      label: `요청 버튼 ${cfg.buttons.length + 1}`,
      groupId: state.groups[0]?.id || "",
      urgentGroupId: state.groups[0]?.id || "",
      bg: cfg.defaultBg,
      color: cfg.defaultText
    });
  }

  const wsListEl = document.getElementById("adminWorkStatusList");
  if (wsListEl) {
    const wsOpts = getWorkStatusOptions();
    wsListEl.innerHTML = wsOpts.length
      ? wsOpts.map((opt) => buildAdminWorkStatusRowHtml(opt)).join("")
      : `<div class="empty-state">등록된 작업중 옵션이 없습니다. '+ 옵션 추가'를 눌러 추가하세요.</div>`;
  }

  const btnList = document.getElementById("adminButtonList");
  btnList.innerHTML = cfg.buttons
    .slice(0, count)
    .map(
      (b, idx) => {
        const urgentGid = b.urgentGroupId || b.groupId;
        return `
      <div class="admin-item-row" data-btn-idx="${idx}">
        <div class="admin-item-inline">
          <strong>버튼 #${idx + 1}</strong>
          <input type="text" class="cfg-btn-label" value="${escapeHtml(b.label)}" placeholder="버튼 텍스트" />
          <label>기본그룹
            <select class="cfg-btn-group">
              ${state.groups
                .map(
                  (g) =>
                    `<option value="${escapeHtml(g.id)}" ${g.id === b.groupId ? "selected" : ""}>${escapeHtml(g.name)}</option>`
                )
                .join("")}
            </select>
          </label>
          <label>지게차그룹
            <select class="cfg-btn-urgent-group">
              ${state.groups
                .map(
                  (g) =>
                    `<option value="${escapeHtml(g.id)}" ${g.id === urgentGid ? "selected" : ""}>${escapeHtml(g.name)}</option>`
                )
                .join("")}
            </select>
          </label>
          <label>배경 <input type="color" class="cfg-btn-bg" value="${escapeHtml(b.bg || cfg.defaultBg)}" /></label>
          <label>글자 <input type="color" class="cfg-btn-color" value="${escapeHtml(b.color || cfg.defaultText)}" /></label>
        </div>
      </div>
    `;
      }
    )
    .join("");

  // 그룹 목록 & 담당자 배정
  const grpList = document.getElementById("adminGroupList");
  grpList.innerHTML = state.groups
    .map((g) => {
      const staffCheckboxes = state.staff
        .map((s) => {
          const checked = (g.staffIds || []).includes(s.id) ? "checked" : "";
          return `
            <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.82rem;">
              <input type="checkbox" data-assign-group="${escapeHtml(g.id)}" data-assign-staff="${escapeHtml(s.id)}" ${checked} />
              ${escapeHtml(s.name)}
            </label>
          `;
        })
        .join("");

      return `
        <div class="admin-item-row">
          <div class="admin-item-inline">
            <input type="text" value="${escapeHtml(g.name)}" data-rename-group="${escapeHtml(g.id)}" />
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn-secondary" data-save-group="${escapeHtml(g.id)}">이름 저장</button>
              <button type="button" class="btn-danger" data-delete-group="${escapeHtml(g.id)}">삭제</button>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;">
            <span class="muted">배정 담당자:</span>
            ${staffCheckboxes || '<span class="muted">등록된 담당자 없음</span>'}
          </div>
        </div>
      `;
    })
    .join("");

  // 담당자 목록
  const stfList = document.getElementById("adminStaffList");
  stfList.innerHTML = state.staff.length
    ? state.staff
        .map(
          (s, idx) => `
          <div class="admin-item-row">
            <div class="admin-item-inline">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap;">
                <span class="staff-order-btns">
                  <button type="button" class="btn-order-sm" data-move-staff="up" data-staff-id="${escapeHtml(s.id)}" ${idx === 0 ? "disabled" : ""} title="위로 이동" aria-label="위로 이동">▲</button>
                  <button type="button" class="btn-order-sm" data-move-staff="down" data-staff-id="${escapeHtml(s.id)}" ${idx === state.staff.length - 1 ? "disabled" : ""} title="아래로 이동" aria-label="아래로 이동">▼</button>
                </span>
                <span>
                  <strong>${escapeHtml(s.name)}</strong> (${escapeHtml(s.role || "담당자")} · ${escapeHtml(s.phone || "-")})
                  ${s.claimedByDeviceId ? `<span class="pill pill-live" style="margin-left:6px;">기기 등록됨</span>` : `<span class="pill" style="margin-left:6px;">미등록</span>`}
                </span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${s.claimedByDeviceId ? `<button type="button" class="btn-secondary" data-unlock-staff="${escapeHtml(s.id)}">기기 잠금 해제</button>` : ""}
                <button type="button" class="btn-danger" data-delete-staff="${escapeHtml(s.id)}">삭제</button>
              </div>
            </div>
          </div>
        `
        )
        .join("")
    : `<div class="empty-state">등록된 담당자가 없습니다.</div>`;
}

/* ============================================================================
 * 화면 전환 & 모달 제어
 * ============================================================================ */
function openPasswordModal(action, titleText) {
  state.pendingPasswordAction = action;
  const titleEl = document.querySelector("#passwordModal .modal-header h3");
  if (titleEl && titleText) titleEl.textContent = titleText;
  document.getElementById("adminPasswordInput").value = "";
  document.getElementById("passwordErrorMsg").classList.add("hidden");
  document.getElementById("passwordModal").classList.remove("hidden");
  setTimeout(() => document.getElementById("adminPasswordInput").focus(), 50);
}

function switchView(viewName) {
  if (viewName === "admin" && !state.adminUnlocked) {
    openPasswordModal("admin", "전체설정 비밀번호 확인");
    return;
  }

  state.currentView = viewName;
  document.querySelectorAll(".nav-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.view === viewName);
  });
  document.querySelectorAll(".view").forEach((v) => {
    v.classList.toggle("active", v.id === `view-${viewName}`);
  });

  if (viewName === "admin") renderAdminView();
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add("hidden");
  if (id === "requestModal") {
    requestModalIssued = true;
    currentRequestModalToken = "";
    el.dataset.modalToken = "";
  }
}

/* ============================================================================
 * 관리자 저장 헬퍼
 * ============================================================================ */
async function saveSettingsToStore(newSettings) {
  state.settings = newSettings;
  if (state.isFirebase && fb) {
    await fb.setDoc(fb.doc(fb.db, COLLECTIONS.SETTINGS, "main_config"), newSettings);
  } else {
    persistDemoState();
    renderAll();
  }
}

async function saveGroupToStore(group) {
  if (state.isFirebase && fb) {
    await fb.setDoc(fb.doc(fb.db, COLLECTIONS.GROUPS, group.id), group);
  } else {
    const idx = state.groups.findIndex((g) => g.id === group.id);
    if (idx >= 0) state.groups[idx] = group;
    else state.groups.push(group);
    persistDemoState();
    renderAll();
  }
}

async function deleteGroupFromStore(groupId) {
  if (state.groups.length <= 1) {
    showToast("최소 1개의 그룹이 필요합니다.", "warn");
    return;
  }
  if (state.isFirebase && fb) {
    await fb.deleteDoc(fb.doc(fb.db, COLLECTIONS.GROUPS, groupId));
  } else {
    state.groups = state.groups.filter((g) => g.id !== groupId);
    if (state.selectedGroupId === groupId) {
      state.selectedGroupId = state.groups[0].id;
    }
    persistDemoState();
    renderAll();
  }
}

async function saveStaffToStore(staff) {
  if (state.isFirebase && fb) {
    await fb.setDoc(fb.doc(fb.db, COLLECTIONS.STAFF, staff.id), staff);
  } else {
    const idx = state.staff.findIndex((s) => s.id === staff.id);
    if (idx >= 0) state.staff[idx] = staff;
    else state.staff.push(staff);
    persistDemoState();
    renderAll();
  }
}

async function deleteStaffFromStore(staffId) {
  if (state.isFirebase && fb) {
    await fb.deleteDoc(fb.doc(fb.db, COLLECTIONS.STAFF, staffId));
  } else {
    state.staff = state.staff.filter((s) => s.id !== staffId);
    state.groups.forEach((g) => {
      g.staffIds = (g.staffIds || []).filter((id) => id !== staffId);
    });
    persistDemoState();
    renderAll();
  }
}

/* ============================================================================
 * 이벤트 바인딩
 * ============================================================================ */
function bindEvents() {
  function setKioskFullscreen(enable) {
    state.isKioskFullscreen = enable;
    const shell = document.getElementById("app");
    const btn = document.getElementById("fullscreenToggleBtn");
    const enterIcon = document.getElementById("fsIconEnter");
    const exitIcon = document.getElementById("fsIconExit");

    shell.classList.toggle("kiosk-fullscreen", enable);
    btn.classList.toggle("active", enable);
    renderMainView();
    updateConnectionHeartbeat();
    enterIcon.classList.toggle("hidden", enable);
    exitIcon.classList.toggle("hidden", !enable);
    btn.title = enable ? "전체화면 해제 (비밀번호 필요)" : "전체화면 전환";

    try {
      if (enable && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (!enable && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch {
      /* ignore fullscreen API restrictions */
    }
  }

  function setDashboardFullscreen(enable) {
    state.isDashboardFullscreen = enable;
    const shell = document.getElementById("app");
    const btn = document.getElementById("dashboardFullscreenToggleBtn");
    const enterIcon = document.getElementById("dashFsIconEnter");
    const exitIcon = document.getElementById("dashFsIconExit");

    if (enable && state.isKioskFullscreen) {
      setKioskFullscreen(false);
    }
    shell.classList.toggle("dashboard-fullscreen", enable);
    updateConnectionHeartbeat();
    if (btn) {
      btn.classList.toggle("active", enable);
      btn.title = enable ? "현황판 전체화면 해제 (비밀번호 필요)" : "현황판만 전체화면 전환";
    }
    if (enterIcon) enterIcon.classList.toggle("hidden", enable);
    if (exitIcon) exitIcon.classList.toggle("hidden", !enable);

    try {
      if (enable && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (!enable && !state.isKioskFullscreen && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch {
      /* ignore fullscreen API restrictions */
    }
  }

  // 메인화면 전체화면 아이콘 버튼 토글 (해제 시 비밀번호 확인)
  document.getElementById("fullscreenToggleBtn").addEventListener("click", () => {
    if (!state.isKioskFullscreen) {
      setKioskFullscreen(true);
    } else {
      openPasswordModal("exitFullscreen", "전체화면 해제 비밀번호 확인");
    }
  });

  // 실시간 현황판만 전체화면 아이콘 버튼 토글 (해제 시 비밀번호 확인)
  document.getElementById("dashboardFullscreenToggleBtn")?.addEventListener("click", () => {
    if (!state.isDashboardFullscreen) {
      setDashboardFullscreen(true);
    } else {
      openPasswordModal("exitDashboardFullscreen", "현황판 전체화면 해제 비밀번호 확인");
    }
  });

  // 네비게이션 탭
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  // 알림 ON/OFF 스위치 (OFF 시 서버 FCM 토큰도 해제하여 백그라운드 푸시 완전 차단)
  document.getElementById("globalNotifyToggle").addEventListener("change", async (e) => {
    const wantOn = e.target.checked;
    if (wantOn) {
      const permOk = await enableWebPush();
      if (!permOk) {
        e.target.checked = false;
        state.notifyEnabled = false;
        safeStorageSet(STORAGE_KEYS.NOTIFY, false);
        renderHeaderAndNav();
        return;
      }
      if (state.isFirebase && !state.fcmToken) {
        showToast("알림은 켜졌으나 푸시 토큰 발급이 지연되었습니다. (?) 버튼에서 등록 상태를 확인하세요.", "warn");
      }
    } else if (state.isFirebase && fb && state.fcmToken) {
      try {
        await fb.deleteDoc(fb.doc(fb.db, COLLECTIONS.PUSH_TOKENS, state.fcmToken));
        safeStorageSet(STORAGE_KEYS.PUSH_SYNC_SIG, "");
      } catch (err) {
        console.warn("FCM 토큰 해제 실패:", err);
      }
    }
    state.notifyEnabled = wantOn;
    safeStorageSet(STORAGE_KEYS.NOTIFY, wantOn);
    renderHeaderAndNav();
    showToast(wantOn ? "현재 기기 알림이 켜졌습니다." : "현재 기기 알림이 꺼졌습니다.", "info");
  });

  // 푸시 안내 모달
  document.getElementById("pushGuideBtn").addEventListener("click", () => {
    const verEl = document.getElementById("appVersionLabel");
    if (verEl) verEl.textContent = APP_VERSION;
    updatePushGuideLabels();
    document.getElementById("pushGuideModal").classList.remove("hidden");
  });

  document.getElementById("requestPermissionBtn").addEventListener("click", async () => {
    const ok = await enableWebPush();
    if (ok) {
      state.notifyEnabled = true;
      safeStorageSet(STORAGE_KEYS.NOTIFY, true);
      renderHeaderAndNav();
      showToast("알림 권한이 허용되었습니다.", "success");
    }
  });

  document.getElementById("dismissIosBannerBtn").addEventListener("click", () => {
    safeStorageSet(STORAGE_KEYS.IOS_BANNER_DISMISSED, true);
    document.getElementById("iosInstallBanner").classList.add("hidden");
  });

  // 모달 닫기
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });

  function updateRequestModalGroupDisplay() {
    const btnId = document.getElementById("reqButtonId").value;
    const btn = state.settings.buttons.find((b) => b.id === btnId);
    if (!btn) return;
    const isUrgent = document.getElementById("reqIsUrgent").checked;
    const targetGid = isUrgent ? (btn.urgentGroupId || btn.groupId) : btn.groupId;
    const grp = state.groups.find((g) => g.id === targetGid);
    const reqGroupNameEl = document.getElementById("reqGroupName");
    if (reqGroupNameEl) {
      reqGroupNameEl.textContent = isUrgent
        ? `${grp?.name || "미지정"} (지게차)`
        : (grp?.name || "미지정");
    }
  }

  document.getElementById("reqIsUrgent").addEventListener("change", updateRequestModalGroupDisplay);

  // 메인화면 버튼 클릭 -> 요청 팝업 (수량 버튼 렌더링 및 첫 번째 버튼 기본 선택)
  document.getElementById("kioskButtonGrid").addEventListener("click", (e) => {
    if (isIssuingTicket) return;
    const btnEl = e.target.closest("[data-request-btn]");
    if (!btnEl) return;
    if (!state.personal.locked || !(state.personal.name || "").trim()) {
      showToast("개인설정에서 담당자 등록을 먼저 확정한 후 번호표를 발급할 수 있습니다.", "warn");
      switchView("personal");
      return;
    }
    const pauseStatus = isKioskPausedNow();
    if (pauseStatus.paused) {
      showToast(pauseStatus.notice, "warn");
      return;
    }
    const btn = state.settings.buttons.find((b) => b.id === btnEl.dataset.requestBtn);
    if (!btn) return;
    document.getElementById("reqButtonId").value = btn.id;
    const reqTitleEl = document.getElementById("requestModalTitle");
    if (reqTitleEl) {
      reqTitleEl.textContent = `${btn.label}수령요청`;
    }

    const opts = (state.settings.quantityOptions && state.settings.quantityOptions.length)
      ? state.settings.quantityOptions
      : DEFAULT_SETTINGS.quantityOptions;
    const qtyGrid = document.getElementById("reqQuantityButtons");
    qtyGrid.innerHTML = opts
      .map((opt, idx) => `<button type="button" class="qty-option-btn ${idx === 0 ? "active" : ""}" data-qty-val="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`)
      .join("");
    document.getElementById("reqQuantity").value = opts[0];
    document.getElementById("reqPhone").value = "";
    document.getElementById("reqPhoneHint").textContent = state.settings.phoneHintText || DEFAULT_SETTINGS.phoneHintText;
    const tenkey = document.getElementById("phoneTenkey");
    tenkey.classList.remove("tenkey-sm", "tenkey-md", "tenkey-lg");
    tenkey.classList.add(`tenkey-${state.settings.tenkeySize || "md"}`);
    document.getElementById("reqIsUrgent").checked = true;
    updateRequestModalGroupDisplay();
    currentRequestModalToken = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    requestModalIssued = false;
    const reqModalEl = document.getElementById("requestModal");
    reqModalEl.dataset.modalToken = currentRequestModalToken;
    const reqSubmitBtn = document.querySelector('#requestForm button[type="submit"]');
    if (reqSubmitBtn) {
      if (!reqSubmitBtn.dataset.origText) reqSubmitBtn.dataset.origText = reqSubmitBtn.textContent;
      reqSubmitBtn.disabled = false;
      reqSubmitBtn.style.pointerEvents = "";
      reqSubmitBtn.textContent = reqSubmitBtn.dataset.origText;
    }
    reqModalEl.classList.remove("hidden");
  });

  document.getElementById("reqQuantityButtons").addEventListener("click", (e) => {
    const qBtn = e.target.closest("[data-qty-val]");
    if (!qBtn) return;
    document.querySelectorAll("#reqQuantityButtons .qty-option-btn").forEach((el) => el.classList.remove("active"));
    qBtn.classList.add("active");
    document.getElementById("reqQuantity").value = qBtn.dataset.qtyVal;
  });

  function formatKoreanPhoneDigits(digits) {
    if (digits.length <= 3) return digits;
    if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7, 11)}`;
  }

  document.getElementById("phoneTenkey").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-key]");
    if (!btn) return;
    const input = document.getElementById("reqPhone");
    let digits = input.value.replace(/[^0-9]/g, "");
    const key = btn.dataset.key;
    if (key === "clear") {
      digits = "";
    } else if (key === "back") {
      digits = digits.slice(0, -1);
    } else if (digits.length < 11) {
      digits += key;
    }
    input.value = formatKoreanPhoneDigits(digits);
  });

  // 요청 폼 제출 (팝업 1개당 절대 1회만 발급)
  document.getElementById("requestForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const modalEl = document.getElementById("requestModal");
    if (!modalEl || modalEl.classList.contains("hidden")) return;
    if (isIssuingTicket || requestModalIssued) return;
    const activeToken = modalEl.dataset.modalToken || currentRequestModalToken;
    if (!activeToken) return;
    if (!state.personal.locked || !(state.personal.name || "").trim()) {
      closeModal("requestModal");
      showToast("개인설정에서 담당자 등록을 먼저 확정한 후 번호표를 발급할 수 있습니다.", "warn");
      switchView("personal");
      return;
    }
    const pauseStatus = isKioskPausedNow();
    if (pauseStatus.paused) {
      closeModal("requestModal");
      showToast(pauseStatus.notice, "warn");
      return;
    }
    const buttonId = document.getElementById("reqButtonId").value;
    const quantity = document.getElementById("reqQuantity").value;
    const phone = document.getElementById("reqPhone").value.trim();
    const digits = phone.replace(/[^0-9]/g, "");
    if (digits.length < 9) {
      showToast("방문자 핸드폰 번호를 입력해 주세요.", "warn");
      return;
    }
    const isUrgent = document.getElementById("reqIsUrgent").checked;
    const submitBtn = e.currentTarget.querySelector('button[type="submit"]');
    if (submitBtn && submitBtn.disabled) return;
    const origText = submitBtn ? (submitBtn.dataset.origText || submitBtn.textContent) : "";
    if (submitBtn) {
      submitBtn.dataset.origText = origText;
      submitBtn.disabled = true;
      submitBtn.style.pointerEvents = "none";
      submitBtn.textContent = "발급 중...";
    }

    isIssuingTicket = true;
    requestModalIssued = true;
    let createAttempted = false;
    let slowTimer = null;
    try {
      if (state.isFirebase) {
        if (!fb || !initialSnapshotDone) {
          showLoadingOverlay("번호표 발급 중입니다...", 10000, true);
        } else {
          slowTimer = setTimeout(() => showLoadingOverlay("번호표 발급 중입니다...", 10000, true), 1500);
        }
        const ready = await ensureFirebaseReady();
        if (!ready) {
          requestModalIssued = false;
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.style.pointerEvents = "";
            submitBtn.textContent = origText;
          }
          showToast("서버에 연결 중입니다. 잠시 후 다시 시도해 주세요.", "warn");
          return;
        }
      }

      createAttempted = true;
      const ticket = await createTicket({
        buttonId,
        quantity,
        phone,
        isUrgent,
        ticketId: `tkt_${activeToken}`
      });
      closeModal("requestModal");
      if (ticket) {
        document.getElementById("issuedNumberDisplay").textContent = ticket.ticketNumber;
        document.getElementById("issuedDetailText").textContent = `${ticket.buttonName} · 수량 ${ticket.quantity}`;
        document.getElementById("ticketIssuedModal").classList.remove("hidden");
      }
    } catch (err) {
      console.error("번호표 발급 오류:", err);
      if (createAttempted) {
        closeModal("requestModal");
      } else {
        requestModalIssued = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.style.pointerEvents = "";
          submitBtn.textContent = origText;
        }
      }
      showToast(err.message || "번호표 발급에 실패했습니다. 네트워크를 확인해 주세요.", "danger");
    } finally {
      if (slowTimer) clearTimeout(slowTimer);
      if (initialSnapshotDone || !state.isFirebase) hideLoadingOverlay();
      isIssuingTicket = false;
    }
  });

  // 최근 완료/취소 내역 펼칠 때만 1회 조회 (읽기 절약)
  const historyDetailsEl = document.getElementById("groupHistoryDetails");
  if (historyDetailsEl) {
    historyDetailsEl.addEventListener("toggle", async () => {
      if (!historyDetailsEl.open || !state.isFirebase || !fb) return;
      try {
        const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
        const histLimit = Math.max(40, (Number(state.settings.historyLimit) || 20) * 3);
        const hq = fb.query(
          fb.collection(fb.db, COLLECTIONS.TICKETS),
          fb.where("createdAt", ">=", oneDayAgo),
          fb.orderBy("createdAt", "desc"),
          fb.limit(histLimit)
        );
        const snap = await fb.getDocs(hq);
        state.historyTickets = getResolvedTickets(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        state.historyLoaded = true;
        renderGroupView();
      } catch (err) {
        console.warn("최근 완료/취소 내역 조회 실패:", err);
      }
    });
  }

  // 그룹 탭 선택
  document.getElementById("groupTabBar").addEventListener("click", (e) => {
    const tab = e.target.closest("[data-select-group]");
    if (!tab) return;
    state.selectedGroupId = tab.dataset.selectGroup;
    renderGroupView();
  });

  function openAssignModal(ticketId) {
    if (!state.personal.locked || !(state.personal.name || "").trim()) {
      showToast("개인설정에서 담당자 등록을 먼저 확정한 후 지정할 수 있습니다.", "warn");
      switchView("personal");
      return;
    }
    const ticket = state.tickets.find((t) => t.id === ticketId);
    if (!ticket || ticket.status !== "대기중") {
      showToast("대기중인 요청만 지정할 수 있습니다.", "warn");
      return;
    }
    const group = state.groups.find((g) => g.id === ticket.groupId);
    const assignedIds = new Set(group?.staffIds || []);
    const candidates = state.staff.filter((s) => assignedIds.has(s.id));
    if (!candidates.length) {
      showToast("이 그룹에 배정된 담당자가 없습니다.", "warn");
      return;
    }

    document.getElementById("assignTicketId").value = ticket.id;
    document.getElementById("assignTicketInfo").textContent = `${ticket.isUrgent ? "🚜 " : ""}${ticket.ticketNumber} · ${ticket.buttonName}`;
    const sel = document.getElementById("assignTargetStaff");
    sel.innerHTML = candidates
      .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}${s.role ? ` (${escapeHtml(s.role)})` : ""}</option>`)
      .join("");
    document.getElementById("assignModal").classList.remove("hidden");
  }

  document.getElementById("assignForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const tid = document.getElementById("assignTicketId").value;
    const targetStaffId = document.getElementById("assignTargetStaff").value;
    closeModal("assignModal");
    await assignTicket(tid, targetStaffId);
  });

  function openTransferModal(ticketId) {
    const ticket = state.tickets.find((t) => t.id === ticketId);
    if (!ticket || ticket.status !== "대기중") {
      showToast("대기중인 요청만 이관할 수 있습니다.", "warn");
      return;
    }
    const activeButtons = (state.settings.buttons || []).slice(0, Number(state.settings.buttonCount) || 4);
    const otherButtons = activeButtons.filter((b) => b.id !== ticket.buttonId);
    if (!otherButtons.length) {
      showToast("이관할 수 있는 다른 버튼이 없습니다.", "warn");
      return;
    }

    document.getElementById("transferTicketId").value = ticket.id;
    document.getElementById("transferTicketInfo").textContent = `${ticket.isUrgent ? "🚜 " : ""}${ticket.ticketNumber} · ${ticket.buttonName}`;
    const sel = document.getElementById("transferTargetButton");
    sel.innerHTML = otherButtons
      .map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.label)}</option>`)
      .join("");
    document.getElementById("transferModal").classList.remove("hidden");
  }

  document.getElementById("transferForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const tid = document.getElementById("transferTicketId").value;
    const targetBtnId = document.getElementById("transferTargetButton").value;
    closeModal("transferModal");
    await transferTicket(tid, targetBtnId);
  });

  // 그룹 화면 카드 액션 (응대 / 이관 / 완료 / 취소)
  document.getElementById("view-group").addEventListener("click", (e) => {
    const respBtn = e.target.closest("[data-respond-id]");
    if (respBtn) return respondToTicket(respBtn.dataset.respondId);

    const assignBtn = e.target.closest("[data-assign-id]");
    if (assignBtn) return openAssignModal(assignBtn.dataset.assignId);

    const transferBtn = e.target.closest("[data-transfer-id]");
    if (transferBtn) return openTransferModal(transferBtn.dataset.transferId);

    const compBtn = e.target.closest("[data-complete-id]");
    if (compBtn) return updateTicketStatus(compBtn.dataset.completeId, "완료");

    const cancelBtn = e.target.closest("[data-cancel-id]");
    if (cancelBtn) return updateTicketStatus(cancelBtn.dataset.cancelId, "취소");
  });

  // 개인설정 이름 드롭다운 선택 시 역할/전화번호 자동 입력
  document.getElementById("personalNameSelect").addEventListener("change", (e) => {
    const staff = state.staff.find((s) => s.id === e.target.value);
    if (staff) {
      document.getElementById("personalRole").value = staff.role || "";
      document.getElementById("personalPhone").value = staff.phone || "";
    } else {
      document.getElementById("personalRole").value = "";
      document.getElementById("personalPhone").value = "";
    }
  });

  // 개인설정 저장 (1인 1기기 선점 잠금)
  document.getElementById("personalForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const startView = document.getElementById("personalStartView").value;
    const soundEnabled = document.getElementById("personalSoundEnabled").value !== "off";

    // 이미 기기 등록 잠금된 경우 시작 화면 및 소리 설정 업데이트
    if (state.personal.locked && state.personal.staffId) {
      state.personal.startView = startView;
      state.personal.soundEnabled = soundEnabled;
      safeStorageSet(STORAGE_KEYS.PERSONAL, state.personal);
      showToast("개인설정이 저장되었습니다.", "success");
      return;
    }

    const staffId = document.getElementById("personalNameSelect").value;
    const staff = state.staff.find((s) => s.id === staffId);
    if (!staff) {
      showToast("전체설정에 등록된 담당자를 선택해 주세요.", "warn");
      return;
    }

    if (state.isFirebase && fb) {
      try {
        await fb.runTransaction(fb.db, async (tx) => {
          const ref = fb.doc(fb.db, COLLECTIONS.STAFF, staff.id);
          const snap = await tx.get(ref);
          if (!snap.exists()) throw new Error("등록되지 않은 담당자입니다.");
          const data = snap.data();
          if (data.claimedByDeviceId && data.claimedByDeviceId !== MY_DEVICE_ID) {
            throw new Error("이미 다른 기기에서 사용 중인 담당자입니다.");
          }
          tx.update(ref, {
            claimedByDeviceId: MY_DEVICE_ID,
            claimedAt: Date.now()
          });
        });
      } catch (err) {
        showToast(err.message || "담당자 기기 등록에 실패했습니다.", "danger");
        return;
      }
    } else {
      if (staff.claimedByDeviceId && staff.claimedByDeviceId !== MY_DEVICE_ID) {
        showToast("이미 다른 기기에서 사용 중인 담당자입니다.", "danger");
        return;
      }
      staff.claimedByDeviceId = MY_DEVICE_ID;
      staff.claimedAt = Date.now();
      persistDemoState();
    }

    state.personal = {
      staffId: staff.id,
      name: staff.name,
      role: staff.role || "",
      phone: staff.phone || "",
      startView,
      soundEnabled,
      locked: true
    };
    safeStorageSet(STORAGE_KEYS.PERSONAL, state.personal);
    syncPushTokenMetadata();
    renderAll();
    showToast(`${staff.name} 님이 이 기기에 등록되었습니다. (변경 불가)`, "success");
  });

  // 전체설정 / 전체화면 해제 비밀번호 확인 (Firebase Authentication 서버 검증)
  document.getElementById("passwordForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("adminPasswordInput").value;
    const errEl = document.getElementById("passwordErrorMsg");
    const submitBtn = e.currentTarget.querySelector('button[type="submit"]');
    const origText = submitBtn ? submitBtn.textContent : "";
    errEl.classList.add("hidden");

    if (!state.isFirebase) {
      errEl.textContent = "서버(Firebase) 연결 상태에서 관리자 로그인을 이용해 주세요.";
      errEl.classList.remove("hidden");
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "확인 중...";
    }

    try {
      const ready = await ensureFirebaseReady();
      if (!ready || !fb || !fb.signInWithEmailAndPassword || !fb.auth) {
        throw new Error("AUTH_NOT_READY");
      }
      await fb.signInWithEmailAndPassword(fb.auth, ADMIN_EMAIL, input);
      const action = state.pendingPasswordAction;
      state.pendingPasswordAction = null;
      closeModal("passwordModal");
      if (action === "exitFullscreen") {
        setKioskFullscreen(false);
      } else if (action === "exitDashboardFullscreen") {
        setDashboardFullscreen(false);
      } else {
        state.adminUnlocked = true;
        switchView("admin");
      }
    } catch (err) {
      console.warn("관리자 인증 실패:", err && err.code ? err.code : err);
      const code = err && err.code ? err.code : "";
      if (code === "auth/too-many-requests") {
        errEl.textContent = "시도 횟수가 많습니다. 잠시 후 다시 시도해 주세요.";
      } else if (code === "auth/network-request-failed" || (err && err.message === "AUTH_NOT_READY")) {
        errEl.textContent = "네트워크 연결을 확인한 뒤 다시 시도해 주세요.";
      } else {
        errEl.textContent = "비밀번호가 일치하지 않습니다.";
      }
      errEl.classList.remove("hidden");
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = origText;
      }
    }
  });

  // 전체설정 버튼 개수 변경 시 즉시 폼 재렌더
  document.getElementById("cfgButtonCount").addEventListener("change", (e) => {
    state.settings.buttonCount = Math.max(1, Math.min(12, Number(e.target.value) || 4));
    renderAdminView();
  });

  // 기간별 CSV 다운로드 (실시간 조회는 최근 3일만, CSV는 선택한 전체 기간 조회)
  document.getElementById("exportCsvBtn").addEventListener("click", async () => {
    const startStr = document.getElementById("csvStartDate").value;
    const endStr = document.getElementById("csvEndDate").value;
    if (!startStr || !endStr) {
      showToast("시작일과 종료일을 모두 선택해 주세요.", "warn");
      return;
    }
    const startMs = new Date(`${startStr}T00:00:00`).getTime();
    const endMs = new Date(`${endStr}T23:59:59.999`).getTime();
    if (startMs > endMs) {
      showToast("시작일이 종료일보다 늦을 수 없습니다.", "warn");
      return;
    }

    let sourceTickets = state.tickets;
    if (state.isFirebase && fb) {
      try {
        const csvQ = fb.query(
          fb.collection(fb.db, COLLECTIONS.TICKETS),
          fb.where("createdAt", ">=", startMs),
          fb.where("createdAt", "<=", endMs),
          fb.orderBy("createdAt", "asc")
        );
        const snap = await fb.getDocs(csvQ);
        sourceTickets = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (err) {
        console.warn("기간별 Firestore 조회 실패, 메모리 캐시 사용:", err);
      }
    }

    const filtered = getResolvedTickets(sourceTickets)
      .filter((t) => t.createdAt >= startMs && t.createdAt <= endMs)
      .sort((a, b) => a.createdAt - b.createdAt);

    if (!filtered.length) {
      showToast("선택한 기간에 해당하는 데이터가 없습니다.", "warn");
      return;
    }

    const fmtDt = (ts) => (ts ? new Date(ts).toLocaleString("ko-KR") : "");
    const csvEsc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const headers = ["접수번호", "지게차여부", "버튼명", "그룹명", "수량", "연락처", "상태", "응대자", "요청일시", "응대일시", "완료일시", "대기시간(분)"];
    const rows = filtered.map((t) => {
      const grp = state.groups.find((g) => g.id === t.groupId);
      const waitMin = t.acceptedAt && t.createdAt ? ((t.acceptedAt - t.createdAt) / 60000).toFixed(1) : "";
      return [
        t.ticketNumber,
        t.isUrgent ? "지게차" : "일반",
        t.buttonName,
        grp?.name || "",
        t.quantity,
        t.phone || "",
        t.status,
        t.responderName || "",
        fmtDt(t.createdAt),
        fmtDt(t.acceptedAt),
        fmtDt(t.completedAt),
        waitMin
      ].map(csvEsc).join(",");
    });

    const csvContent = "\uFEFF" + [headers.map(csvEsc).join(","), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kiosk_tickets_${startStr.replaceAll("-", "")}_${endStr.replaceAll("-", "")}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`${filtered.length}건의 데이터를 CSV로 다운로드했습니다.`, "success");
  });

  // 알림 소리 미리듣기
  document.getElementById("testAlertSoundBtn")?.addEventListener("click", () => {
    const soundKind = document.getElementById("cfgAlertSound").value || "chime";
    const vol = Number(document.getElementById("cfgAlertVolume")?.value) || 100;
    playAlertTone(false, soundKind, vol);
  });

  // 개인설정 작업중 드롭다운 변경 시 수동해제 종료시간 입력칸 표시/숨김
  document.getElementById("personalWorkStatusSelect")?.addEventListener("change", () => {
    updatePersonalWorkEndTimeVisibility();
  });

  // 개인설정 작업중 상태 변경 (담당자 잠금 해제 없이 즉시 변경)
  document.getElementById("personalWorkStatusForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.personal.locked || !(state.personal.staffId || state.personal.name)) {
      showToast("먼저 담당자 등록을 확정해 주세요.", "warn");
      return;
    }
    const targetStaff = state.staff.find((s) => s.id === state.personal.staffId)
      || state.staff.find((s) => s.name === state.personal.name);
    if (!targetStaff) {
      showToast("담당자 정보를 찾을 수 없습니다.", "warn");
      return;
    }
    const selectedId = document.getElementById("personalWorkStatusSelect")?.value || "";
    const opt = selectedId ? getWorkStatusOptions().find((o) => o.id === selectedId) : null;
    const nowTs = Date.now();
    const nowDate = new Date(nowTs);
    let updatedFields;

    if (!opt) {
      updatedFields = {
        workStatusOptionId: "",
        workStatus: "",
        workStatusMode: "",
        workStatusStartedAt: null,
        workStatusEndAt: null,
        workStatusAutoReleaseMin: 0,
        workStatusStartLabel: "",
        workStatusEndLabel: ""
      };
    } else if (opt.mode === "fixed") {
      let endAt = parseTimeOnDate(opt.fixedEnd || "17:00", nowDate);
      if (endAt !== null && endAt <= nowTs) {
        const tomorrow = new Date(nowDate.getTime() + 86400000);
        endAt = parseTimeOnDate(opt.fixedEnd || "17:00", tomorrow);
      }
      updatedFields = {
        workStatusOptionId: opt.id,
        workStatus: opt.label,
        workStatusMode: "fixed",
        workStatusStartedAt: nowTs,
        workStatusEndAt: endAt,
        workStatusAutoReleaseMin: 0,
        workStatusStartLabel: opt.fixedStart || "08:00",
        workStatusEndLabel: opt.fixedEnd || "17:00"
      };
    } else if (opt.mode === "manual") {
      const manualEndStr = (document.getElementById("personalWorkEndTime")?.value || "").trim();
      let endAt = null;
      if (manualEndStr) {
        endAt = parseTimeOnDate(manualEndStr, nowDate);
        if (endAt !== null && endAt <= nowTs) {
          showToast("종료시간은 현재 시각 이후로 입력해 주세요.", "warn");
          return;
        }
      }
      updatedFields = {
        workStatusOptionId: opt.id,
        workStatus: opt.label,
        workStatusMode: "manual",
        workStatusStartedAt: nowTs,
        workStatusEndAt: endAt,
        workStatusAutoReleaseMin: 0,
        workStatusStartLabel: "",
        workStatusEndLabel: ""
      };
    } else {
      const min = Math.max(5, Number(opt.autoReleaseMinutes) || 60);
      updatedFields = {
        workStatusOptionId: opt.id,
        workStatus: opt.label,
        workStatusMode: "duration",
        workStatusStartedAt: nowTs,
        workStatusEndAt: nowTs + min * 60000,
        workStatusAutoReleaseMin: min,
        workStatusStartLabel: "",
        workStatusEndLabel: ""
      };
    }

    try {
      if (state.isFirebase && fb) {
        await fb.updateDoc(fb.doc(fb.db, COLLECTIONS.STAFF, targetStaff.id), updatedFields);
      } else {
        Object.assign(targetStaff, updatedFields);
        persistDemoState();
        renderAll();
      }
      if (opt) {
        showToast(`작업중 적용: ${opt.label} (${getStaffWorkTimeDisplay(updatedFields)})`, "success");
      } else {
        showToast("작업중 상태가 해제되었습니다.", "info");
      }
    } catch (err) {
      console.error("작업 상태 변경 오류:", err);
      showToast("작업 상태 변경에 실패했습니다.", "danger");
    }
  });

  // 전체설정 작업중 옵션 추가 / 모드 변경 / 삭제
  document.getElementById("addWorkStatusOptionBtn")?.addEventListener("click", () => {
    const wsListEl = document.getElementById("adminWorkStatusList");
    if (!wsListEl) return;
    const empty = wsListEl.querySelector(".empty-state");
    if (empty) empty.remove();
    const wrapper = document.createElement("div");
    wrapper.innerHTML = buildAdminWorkStatusRowHtml({
      id: `ws_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      label: "",
      mode: "duration",
      autoReleaseMinutes: 60,
      fixedStart: "08:00",
      fixedEnd: "17:00"
    });
    const row = wrapper.firstElementChild;
    wsListEl.appendChild(row);
    row.querySelector(".cfg-ws-label")?.focus();
  });

  document.getElementById("adminWorkStatusList")?.addEventListener("change", (e) => {
    const modeSel = e.target.closest(".cfg-ws-mode");
    if (!modeSel) return;
    const row = modeSel.closest(".admin-work-status-row");
    const detail = row?.querySelector(".ws-mode-detail");
    if (!detail) return;
    const mode = modeSel.value;
    if (mode === "fixed") {
      detail.innerHTML = `<input type="time" class="cfg-ws-fixed-start" value="08:00" title="고정 시작시간" /><span>~</span><input type="time" class="cfg-ws-fixed-end" value="17:00" title="고정 종료시간" />`;
    } else if (mode === "duration") {
      detail.innerHTML = `<input type="number" class="cfg-ws-min" min="5" max="1440" step="5" value="60" title="자동 해제 시간(분)" /><span class="ws-mode-note">분 후 자동 해제</span>`;
    } else {
      detail.innerHTML = `<span class="ws-mode-note">개인이 종료시간 직접 입력 (미입력 시 미정)</span>`;
    }
  });

  document.getElementById("adminWorkStatusList")?.addEventListener("click", (e) => {
    const rmBtn = e.target.closest("[data-remove-ws]");
    if (!rmBtn) return;
    rmBtn.closest(".admin-work-status-row")?.remove();
  });

  // 전체설정 저장
  document.getElementById("saveAdminSettingsBtn").addEventListener("click", async () => {
    const count = Math.max(1, Math.min(12, Number(document.getElementById("cfgButtonCount").value) || 4));
    const buttons = [];
    document.querySelectorAll("#adminButtonList .admin-item-row").forEach((row, idx) => {
      const prev = state.settings.buttons[idx] || { id: `btn_${Date.now()}_${idx}` };
      const groupId = row.querySelector(".cfg-btn-group").value;
      const urgentGroupId = row.querySelector(".cfg-btn-urgent-group")?.value || groupId;
      buttons.push({
        id: prev.id,
        label: row.querySelector(".cfg-btn-label").value.trim() || `버튼 ${idx + 1}`,
        groupId,
        urgentGroupId,
        bg: row.querySelector(".cfg-btn-bg").value,
        color: row.querySelector(".cfg-btn-color").value
      });
    });

    const newSettings = {
      dashboardTitle: document.getElementById("cfgDashboardTitle").value.trim() || "실시간 현황판",
      dashboardTitleScale: Number(document.getElementById("cfgDashboardTitleScale")?.value) || 100,
      dashboardTitleScaleFullscreen: Number(document.getElementById("cfgDashboardTitleScaleFullscreen")?.value) || 100,
      dashboardSubtitle: (document.getElementById("cfgDashboardSubtitle")?.value || "").trim(),
      assignButtonEnabled: document.getElementById("cfgAssignButtonEnabled")?.value === "on",
      autoCompleteOnNext: document.getElementById("cfgAutoCompleteOnNext")?.value !== "off",
      workingListEnabled: document.getElementById("cfgWorkingListEnabled")?.value !== "off",
      promptTitle: document.getElementById("cfgPromptTitle").value.trim() || "수령하실 자재 구분을 선택하세요",
      promptTitleScale: Number(document.getElementById("cfgPromptTitleScale")?.value) || 100,
      promptTitleScaleFullscreen: Number(document.getElementById("cfgPromptTitleScaleFullscreen")?.value) || 100,
      promptSubtitle: document.getElementById("cfgPromptSubtitle").value.trim() || "버튼을 누르면 대기 번호표가 즉시 발급됩니다.",
      phoneHintText: document.getElementById("cfgPhoneHintText").value.trim() || DEFAULT_SETTINGS.phoneHintText,
      quantityOptions: document.getElementById("cfgQuantityOptions").value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      waitingLabel: document.getElementById("cfgWaitingLabel").value.trim() || "대기중",
      activeLabel: document.getElementById("cfgActiveLabel").value.trim() || "접수중",
      buttonCount: count,
      gridCols: Number(document.getElementById("cfgGridCols").value) || 2,
      gridColsFullscreen: Number(document.getElementById("cfgGridColsFullscreen")?.value) || Number(document.getElementById("cfgGridCols").value) || 2,
      buttonSize: document.getElementById("cfgButtonSize").value,
      buttonShape: document.getElementById("cfgButtonShape").value,
      tenkeySize: document.getElementById("cfgTenkeySize").value || "md",
      historyLimit: Math.max(1, Math.min(200, Number(document.getElementById("cfgHistoryLimit").value) || 20)),
      autoCompleteMinutes: Math.max(1, Math.min(120, Number(document.getElementById("cfgAutoCompleteMinutes").value) || 5)),
      alertSound: document.getElementById("cfgAlertSound").value || "chime",
      alertVolume: Number(document.getElementById("cfgAlertVolume")?.value) || 100,
      pauseModeEnabled: document.getElementById("cfgPauseModeEnabled").value === "on",
      pauseScheduleEnabled: document.getElementById("cfgPauseScheduleEnabled").value === "on",
      pauseStartTime: document.getElementById("cfgPauseStartTime").value || "12:00",
      pauseEndTime: document.getElementById("cfgPauseEndTime").value || "13:00",
      pauseNoticeText: document.getElementById("cfgPauseNoticeText").value.trim() || DEFAULT_SETTINGS.pauseNoticeText,
      defaultBg: document.getElementById("cfgDefaultBg").value,
      defaultText: document.getElementById("cfgDefaultText").value,
      workStatusOptions: Array.from(document.querySelectorAll("#adminWorkStatusList .admin-work-status-row"))
        .map((row, idx) => {
          const mode = row.querySelector(".cfg-ws-mode")?.value || "duration";
          return {
            id: row.dataset.wsId || `ws_${Date.now()}_${idx}`,
            label: (row.querySelector(".cfg-ws-label")?.value || "").trim(),
            mode,
            autoReleaseMinutes: mode === "duration"
              ? Math.max(5, Math.min(1440, Number(row.querySelector(".cfg-ws-min")?.value) || 60))
              : 0,
            fixedStart: row.querySelector(".cfg-ws-fixed-start")?.value || "08:00",
            fixedEnd: row.querySelector(".cfg-ws-fixed-end")?.value || "17:00"
          };
        })
        .filter((opt) => opt.label),
      buttons
    };

    await saveSettingsToStore(newSettings);
    showToast("버튼 및 대시보드 설정이 저장되었습니다.", "success");
  });

  // 그룹 추가
  document.getElementById("addGroupForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("newGroupName").value.trim();
    if (!name) return;
    await saveGroupToStore({ id: `grp_${Date.now()}`, name, staffIds: [] });
    document.getElementById("newGroupName").value = "";
    renderAdminView();
    showToast(`'${name}' 그룹이 추가되었습니다.`, "success");
  });

  // 그룹 수정/삭제/담당자 배정
  document.getElementById("adminGroupList").addEventListener("click", async (e) => {
    const saveBtn = e.target.closest("[data-save-group]");
    if (saveBtn) {
      const gid = saveBtn.dataset.saveGroup;
      const input = document.querySelector(`[data-rename-group="${gid}"]`);
      const grp = state.groups.find((g) => g.id === gid);
      if (grp && input.value.trim()) {
        await saveGroupToStore({ ...grp, name: input.value.trim() });
        showToast("그룹명이 변경되었습니다.", "success");
      }
      return;
    }

    const delBtn = e.target.closest("[data-delete-group]");
    if (delBtn) {
      await deleteGroupFromStore(delBtn.dataset.deleteGroup);
      renderAdminView();
    }
  });

  document.getElementById("adminGroupList").addEventListener("change", async (e) => {
    const chk = e.target.closest("[data-assign-group]");
    if (!chk) return;
    const gid = chk.dataset.assignGroup;
    const sid = chk.dataset.assignStaff;
    const grp = state.groups.find((g) => g.id === gid);
    if (!grp) return;
    const set = new Set(grp.staffIds || []);
    if (chk.checked) set.add(sid);
    else set.delete(sid);
    await saveGroupToStore({ ...grp, staffIds: [...set] });
  });

  // 담당자 추가/삭제
  document.getElementById("addStaffForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("newStaffName").value.trim();
    if (!name) return;
    await saveStaffToStore({
      id: `stf_${Date.now()}`,
      name,
      role: document.getElementById("newStaffRole").value.trim(),
      phone: document.getElementById("newStaffPhone").value.trim(),
      sortOrder: state.staff.length
    });
    e.target.reset();
    renderAdminView();
    showToast(`담당자 '${name}' 님이 추가되었습니다.`, "success");
  });

  document.getElementById("adminStaffList").addEventListener("click", async (e) => {
    const moveBtn = e.target.closest("[data-move-staff]");
    if (moveBtn) {
      const sid = moveBtn.dataset.staffId;
      const dir = moveBtn.dataset.moveStaff;
      const idx = state.staff.findIndex((s) => s.id === sid);
      if (idx === -1) return;
      const swapIdx = dir === "up" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= state.staff.length) return;

      const reordered = [...state.staff];
      [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];
      reordered.forEach((s, i) => { s.sortOrder = i; });
      state.staff = reordered;
      renderAll();

      try {
        if (state.isFirebase && fb) {
          await Promise.all(
            reordered.map((s, i) =>
              fb.updateDoc(fb.doc(fb.db, COLLECTIONS.STAFF, s.id), { sortOrder: i })
            )
          );
        } else {
          persistDemoState();
        }
        showToast("담당자 순서가 변경되었습니다.", "success");
      } catch (err) {
        console.error("담당자 순서 저장 오류:", err);
        showToast("순서 저장에 실패했습니다. 네트워크를 확인해 주세요.", "danger");
      }
      return;
    }

    const unlockBtn = e.target.closest("[data-unlock-staff]");
    if (unlockBtn) {
      const sid = unlockBtn.dataset.unlockStaff;
      const target = state.staff.find((s) => s.id === sid);
      if (target) {
        await saveStaffToStore({ ...target, claimedByDeviceId: "", claimedAt: null });
        showToast(`${target.name} 님의 기기 잠금이 해제되었습니다.`, "info");
      }
      return;
    }

    const delBtn = e.target.closest("[data-delete-staff]");
    if (delBtn) {
      await deleteStaffFromStore(delBtn.dataset.deleteStaff);
      renderAdminView();
    }
  });
}


/* ============================================================================
 * 24시간 키오스크 무중단 유지 (Wake Lock + 네트워크 자동 복구 + 메모리 정리)
 * ============================================================================ */
let wakeLockSentinel = null;

async function requestKioskWakeLock() {
  if (!("wakeLock" in navigator)) return;
  try {
    if (document.visibilityState === "visible" && !wakeLockSentinel) {
      wakeLockSentinel = await navigator.wakeLock.request("screen");
      wakeLockSentinel.addEventListener("release", () => {
        wakeLockSentinel = null;
      });
    }
  } catch {
    /* Wake Lock not permitted or unsupported in iframe */
  }
}

function startKioskKeepAlive() {
  requestKioskWakeLock();

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      requestKioskWakeLock();
      refreshActiveTicketsNow();
    }
  });

  window.addEventListener("pageshow", () => {
    refreshActiveTicketsNow();
  });

  window.addEventListener("resize", () => {
    autoFitMiniQtyText();
  });

  window.addEventListener("focus", () => {
    refreshActiveTicketsNow();
  });

  window.addEventListener("online", () => {
    if (state.isFirebase && fb && fb.enableNetwork) {
      fb.enableNetwork(fb.db).catch(() => {});
    }
    showToast("네트워크가 복구되어 실시간 동기화를 재개합니다.", "success");
  });

  // 30분마다 오래된 Set 캐시 정리 및 연결 유지 점검
  setInterval(() => {
    const activeIds = new Set(
      state.tickets.filter((t) => t.status === "대기중" || t.status === "접수중").map((t) => t.id)
    );
    for (const id of knownWaitingRoutes.keys()) {
      if (!activeIds.has(id)) knownWaitingRoutes.delete(id);
    }

    if (state.isFirebase && fb && fb.enableNetwork && navigator.onLine) {
      fb.enableNetwork(fb.db).catch(() => {});
    }
  }, 30 * 60 * 1000);
}

/* ============================================================================
 * 초기화
 * ============================================================================ */
async function bootstrap() {
  const savedPersonal = safeStorageGet(STORAGE_KEYS.PERSONAL, null);
  if (savedPersonal) {
    state.personal = { ...state.personal, ...savedPersonal };
  }
  const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
  setVal("personalRole", state.personal.role || "");
  setVal("personalPhone", state.personal.phone || "");
  setVal("personalStartView", state.personal.startView || "main");
  setVal("personalSoundEnabled", state.personal.soundEnabled === false ? "off" : "on");

  const unlockOnce = () => {
    getAudioContext();
    window.removeEventListener("pointerdown", unlockOnce);
    window.removeEventListener("keydown", unlockOnce);
  };
  window.addEventListener("pointerdown", unlockOnce, { passive: true });
  window.addEventListener("keydown", unlockOnce, { passive: true });

  state.notifyEnabled = Boolean(safeStorageGet(STORAGE_KEYS.NOTIFY, false));

  const cachedSettings = safeStorageGet(STORAGE_KEYS.CACHED_SETTINGS, null);
  if (cachedSettings && typeof cachedSettings === "object") {
    state.settings = { ...DEFAULT_SETTINGS, ...cachedSettings };
    settingsLoadedFromServerOrCache = true;
  } else {
    setTimeout(() => {
      if (!settingsLoadedFromServerOrCache) {
        settingsLoadedFromServerOrCache = true;
        renderMainView();
      }
    }, 1500);
  }

  bindEvents();
  renderAll();
  checkIosInstallBanner();

  const getHashView = () => {
    const h = (window.location.hash || "").replace("#", "");
    return ["main", "group", "personal"].includes(h) ? h : "";
  };
  const initialView = getHashView() || (state.personal.startView && state.personal.startView !== "admin" ? state.personal.startView : "main");
  switchView(initialView);

  window.addEventListener("hashchange", () => {
    const hv = getHashView();
    if (hv) {
      switchView(hv);
      refreshActiveTicketsNow();
    }
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (event) => {
      if (event.data?.type === "NAVIGATE_VIEW") {
        switchView(event.data.view || "group");
        refreshActiveTicketsNow(true);
      }
    });
  }

  if (state.isFirebase && !initialSnapshotDone) {
    showLoadingOverlay("서버 연결 및 목록 불러오는 중...", 4500, true);
  }
  await Promise.all([registerServiceWorkers(), initDataLayer()]);
  if (state.notifyEnabled && "Notification" in window && Notification.permission === "granted") {
    enableWebPush().catch(() => {});
  }
  startTimestampWatcher();
  startFullscreenAutoScroll();
  startKioskKeepAlive();
  window.addEventListener("online", updateConnectionHeartbeat);
  window.addEventListener("offline", updateConnectionHeartbeat);
  document.getElementById("replayCoachMarkBtn")?.addEventListener("click", () => startCoachMark(true));
  setTimeout(() => startCoachMark(false), 600);
}


/* ============================================================================
 * 키오스크 전체화면 대기중·출고중 리스트 자동 롤링 스크롤
 * (시작점/도착점 3초 정지, 부드러운 이동, 터치/마우스 시 일시정지)
 * ============================================================================ */
let __autoScrollStarted = false;
function startFullscreenAutoScroll() {
  if (__autoScrollStarted) return;
  __autoScrollStarted = true;

  const PAUSE_MS = 3000;
  const DOWN_PX_PER_SEC = 28;
  const UP_PX_PER_SEC = 85;
  const listIds = ["mainWaitingList", "mainActiveList"];
  const trackers = {};

  for (const id of listIds) {
    trackers[id] = {
      phase: "pauseTop",
      pauseUntil: 0,
      pos: 0,
      userPaused: false,
      resumeAfter: 0,
      boundEl: null
    };
  }

  let lastTs = performance.now();

  function tick(now) {
    const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;

    for (const id of listIds) {
      const el = document.getElementById(id);
      const tr = trackers[id];
      if (!el) continue;

      if (tr.boundEl !== el) {
        tr.boundEl = el;
        el.addEventListener("pointerenter", () => { tr.userPaused = true; });
        el.addEventListener("pointerleave", () => {
          tr.userPaused = false;
          tr.resumeAfter = performance.now() + 800;
          tr.pos = el.scrollTop;
        });
        el.addEventListener("touchstart", () => { tr.userPaused = true; }, { passive: true });
        el.addEventListener("touchend", () => {
          tr.userPaused = false;
          tr.resumeAfter = performance.now() + 2000;
          tr.pos = el.scrollTop;
        }, { passive: true });
      }

      if (!state.isKioskFullscreen) {
        if (el.scrollTop !== 0) el.scrollTop = 0;
        tr.pos = 0;
        tr.phase = "pauseTop";
        tr.pauseUntil = 0;
        continue;
      }

      const maxScroll = el.scrollHeight - el.clientHeight;
      if (maxScroll <= 4) {
        if (el.scrollTop !== 0) el.scrollTop = 0;
        tr.pos = 0;
        tr.phase = "pauseTop";
        tr.pauseUntil = 0;
        continue;
      }

      if (tr.userPaused || now < tr.resumeAfter) {
        tr.pos = el.scrollTop;
        continue;
      }

      if (tr.pos > maxScroll) tr.pos = maxScroll;

      if (tr.phase === "pauseTop") {
        if (!tr.pauseUntil) tr.pauseUntil = now + PAUSE_MS;
        tr.pos = 0;
        el.scrollTop = 0;
        if (now >= tr.pauseUntil) {
          tr.phase = "down";
          tr.pauseUntil = 0;
        }
      } else if (tr.phase === "down") {
        tr.pos += DOWN_PX_PER_SEC * dt;
        if (tr.pos >= maxScroll) {
          tr.pos = maxScroll;
          el.scrollTop = maxScroll;
          tr.phase = "pauseBottom";
          tr.pauseUntil = now + PAUSE_MS;
        } else {
          el.scrollTop = tr.pos;
        }
      } else if (tr.phase === "pauseBottom") {
        el.scrollTop = maxScroll;
        if (now >= tr.pauseUntil) {
          tr.phase = "up";
          tr.pauseUntil = 0;
        }
      } else if (tr.phase === "up") {
        tr.pos -= UP_PX_PER_SEC * dt;
        if (tr.pos <= 0) {
          tr.pos = 0;
          el.scrollTop = 0;
          tr.phase = "pauseTop";
          tr.pauseUntil = now + PAUSE_MS;
        } else {
          el.scrollTop = tr.pos;
        }
      }
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}


/* ============================================================================
 * 9단계 코치마크(Coach Mark) 가이드 (외부 라이브러리 없음 · 기기별 1회 자동 노출)
 * ============================================================================ */
const COACH_MARK_STORAGE_KEY = "kiosk_coachmark_seen_v1";
const coachState = {
  active: false,
  stepIdx: 0,
  resizeBound: false
};

const COACH_STEPS = [
  {
    view: "main",
    title: "담당자 등록",
    body: "처음 오셨다면 하단 '개인설정'에서 본인 이름을 먼저 등록해 주세요. 등록해야 번호표 발급과 담당 알림이 연결됩니다.",
    getRect: () => getElRect('.nav-tab[data-view="personal"]')
  },
  {
    view: "main",
    title: "자재 버튼 선택",
    body: "필요한 자재 구분 버튼을 눌러 수령 요청을 시작합니다.",
    getRect: () => getElRect("#kioskButtonGrid")
  },
  {
    view: "main",
    title: "실시간 알림 켜기",
    body: "우측 상단 알림 스위치를 ON으로 켜두면 새 요청·지정·지연 알림을 휴대폰으로 바로 받을 수 있습니다.",
    getRect: () => getElRect("label.notify-switch")
  },
  {
    view: "main",
    previewRequestModal: true,
    title: "수량 · 지게차 체크",
    body: "출고 요청 수량을 고르고, 지게차가 필요 없으면 체크박스를 해제해 주세요. (가이드용 예시 화면입니다.)",
    getRect: () => getCombinedRect(["#reqQuantityButtons", ".urgent-toggle-box"])
  },
  {
    view: "main",
    previewRequestModal: true,
    title: "전화번호 입력",
    body: "숫자 키패드로 연락처를 입력하면 담당자가 바로 연락할 수 있어 빠른 출고가 가능합니다.",
    getRect: () => getCombinedRect(["#reqPhone", "#phoneTenkey"])
  },
  {
    view: "group",
    ensureDemoGroupCards: true,
    title: "연락 후 응대 · 지정",
    body: "응대나 지정 전에 요청자의 전화번호를 눌러 바로 전화할 수 있습니다. 직접 받으려면 '응대', 다른 담당자에게 배정하려면 '지정'을 누릅니다.",
    getRect: () => getCombinedRect([
      "#groupWaitingCards .ticket-card:first-child .ticket-meta",
      "#groupWaitingCards .ticket-card:first-child [data-respond-id]",
      "#groupWaitingCards .ticket-card:first-child [data-assign-id]"
    ])
  },
  {
    view: "group",
    ensureDemoGroupCards: true,
    title: "다른 그룹으로 이관",
    body: "내 그룹 담당이 아닌 자재 요청은 '이관' 버튼으로 맞는 그룹에 바로 넘길 수 있습니다.",
    getRect: () => getElRect("#groupWaitingCards .ticket-card:first-child [data-transfer-id]")
  },
  {
    view: "group",
    ensureDemoGroupCards: true,
    title: "출고 완료 처리",
    body: "자재 전달이 끝나면 접수중 카드의 '완료' 버튼을 눌러 정리해 주세요. (미처리 시 설정 시간 후 자동 완료)",
    getRect: () => getElRect("#groupActiveCards .ticket-card:first-child [data-complete-id]")
  },
  {
    view: "main",
    title: "가이드 다시 보기",
    body: "사용법이 헷갈릴 때는 우측 상단 '?' 버튼을 누른 뒤 '사용 가이드 다시 보기'로 언제든 다시 확인할 수 있습니다.",
    getRect: () => getElRect("#pushGuideBtn")
  }
];

function getElRect(selector) {
  const el = document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

function getCombinedRect(selectors) {
  const rects = selectors.map(getElRect).filter(Boolean);
  if (!rects.length) return null;
  const top = Math.min(...rects.map((r) => r.top));
  const left = Math.min(...rects.map((r) => r.left));
  const right = Math.max(...rects.map((r) => r.right));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  return { top, left, right, bottom, width: right - left, height: bottom - top };
}

function openRequestModalPreview() {
  const modal = document.getElementById("requestModal");
  if (!modal) return;
  modal.dataset.coachPreview = "1";
  const firstBtn = (state.settings.buttons && state.settings.buttons[0]) || { label: "배관 자재" };
  const titleEl = document.getElementById("requestModalTitle");
  if (titleEl) titleEl.textContent = `${firstBtn.label}수령요청`;
  const opts = (state.settings.quantityOptions && state.settings.quantityOptions.length)
    ? state.settings.quantityOptions
    : DEFAULT_SETTINGS.quantityOptions;
  const qtyGrid = document.getElementById("reqQuantityButtons");
  if (qtyGrid) {
    qtyGrid.innerHTML = opts
      .map((opt, idx) => `<button type="button" class="qty-option-btn ${idx === 0 ? "active" : ""}" data-qty-val="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`)
      .join("");
  }
  const urgentEl = document.getElementById("reqIsUrgent");
  if (urgentEl) urgentEl.checked = true;
  const phoneEl = document.getElementById("reqPhone");
  if (phoneEl) phoneEl.value = "010-1234-5678";
  modal.classList.remove("hidden");
}

function closeRequestModalPreview() {
  const modal = document.getElementById("requestModal");
  if (!modal || modal.dataset.coachPreview !== "1") return;
  delete modal.dataset.coachPreview;
  modal.classList.add("hidden");
}

function ensureDemoGroupCards() {
  const waitingBox = document.getElementById("groupWaitingCards");
  if (waitingBox && !waitingBox.querySelector(".ticket-card")) {
    const empty = waitingBox.querySelector(".empty-state");
    if (empty) empty.style.display = "none";
    const card = document.createElement("div");
    card.className = "ticket-card coach-demo-card";
    card.innerHTML = `
      <div class="ticket-card-top">
        <span class="ticket-no"><span class="coach-demo-pill">예시</span>🚜 A-001 · 배관 자재</span>
        <div><span class="badge-timer">01:12</span></div>
      </div>
      <div class="ticket-meta">
        <span>수량: <strong>2개</strong></span>
        <span>연락처: <a class="phone-link" href="tel:01012345678">010-1234-5678</a></span>
      </div>
      <div class="ticket-actions">
        <button type="button" class="btn-primary" data-respond-id="coach-demo">응대</button>
        <button type="button" class="btn-secondary" data-assign-id="coach-demo">지정</button>
        <button type="button" class="btn-secondary" data-transfer-id="coach-demo">이관</button>
      </div>`;
    waitingBox.prepend(card);
  }
  const activeBox = document.getElementById("groupActiveCards");
  if (activeBox && !activeBox.querySelector(".ticket-card")) {
    const empty = activeBox.querySelector(".empty-state");
    if (empty) empty.style.display = "none";
    const card = document.createElement("div");
    card.className = "ticket-card coach-demo-card";
    card.innerHTML = `
      <div class="ticket-card-top">
        <span class="ticket-no"><span class="coach-demo-pill">예시</span>🚜 A-001 · 배관 자재</span>
        <span class="badge-timer">00:45</span>
      </div>
      <div class="ticket-meta ticket-meta-grid">
        <span>응대자: <strong>홍길동</strong></span>
        <span></span>
        <span>수량: <strong>2개</strong></span>
        <span>연락처: <a class="phone-link" href="tel:01012345678">010-1234-5678</a></span>
      </div>
      <div class="ticket-actions">
        <button type="button" class="btn-success" data-complete-id="coach-demo">완료</button>
        <button type="button" class="btn-danger" data-cancel-id="coach-demo">취소</button>
      </div>`;
    activeBox.prepend(card);
  }
}

function clearDemoGroupCards() {
  document.querySelectorAll(".coach-demo-card").forEach((el) => el.remove());
  document.querySelectorAll("#groupWaitingCards .empty-state, #groupActiveCards .empty-state").forEach((el) => {
    el.style.display = "";
  });
}

function positionCoachMark(step) {
  const spotlight = document.getElementById("coachSpotlight");
  const tooltip = document.getElementById("coachTooltip");
  const arrow = document.getElementById("coachArrow");
  if (!spotlight || !tooltip || !arrow) return;

  const rawRect = step.getRect();
  if (!rawRect) return;

  const pad = 6;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const top = Math.max(4, rawRect.top - pad);
  const left = Math.max(4, rawRect.left - pad);
  const right = Math.min(vw - 4, rawRect.right + pad);
  const bottom = Math.min(vh - 4, rawRect.bottom + pad);
  const width = Math.max(20, right - left);
  const height = Math.max(20, bottom - top);

  spotlight.style.top = `${top}px`;
  spotlight.style.left = `${left}px`;
  spotlight.style.width = `${width}px`;
  spotlight.style.height = `${height}px`;

  // Measure tooltip height
  const tw = tooltip.offsetWidth || Math.min(330, vw - 24);
  const th = tooltip.offsetHeight || 160;
  const spaceBelow = vh - bottom;
  const spaceAbove = top;
  const placement = (spaceBelow >= th + 20 || spaceBelow >= spaceAbove) ? "bottom" : "top";
  tooltip.dataset.placement = placement;

  let tTop = placement === "bottom" ? bottom + 14 : top - th - 14;
  tTop = Math.max(10, Math.min(vh - th - 10, tTop));

  const targetCenterX = left + width / 2;
  let tLeft = targetCenterX - tw / 2;
  tLeft = Math.max(12, Math.min(vw - tw - 12, tLeft));

  tooltip.style.top = `${tTop}px`;
  tooltip.style.left = `${tLeft}px`;

  const arrowLeft = Math.max(16, Math.min(tw - 28, targetCenterX - tLeft - 6));
  arrow.style.left = `${arrowLeft}px`;
}

function renderCoachStep() {
  if (!coachState.active) return;
  const step = COACH_STEPS[coachState.stepIdx];
  if (!step) {
    finishCoachMark(true);
    return;
  }

  closeRequestModalPreview();
  clearDemoGroupCards();

  if (step.view && state.currentView !== step.view) {
    switchView(step.view);
  }
  if (step.previewRequestModal) {
    openRequestModalPreview();
  }
  if (step.ensureDemoGroupCards) {
    ensureDemoGroupCards();
  }

  document.getElementById("coachStepBadge").textContent = `${coachState.stepIdx + 1}/${COACH_STEPS.length}`;
  document.getElementById("coachTitle").textContent = step.title;
  document.getElementById("coachBody").textContent = step.body;

  const prevBtn = document.getElementById("coachPrevBtn");
  const nextBtn = document.getElementById("coachNextBtn");
  if (prevBtn) prevBtn.classList.toggle("hidden", coachState.stepIdx === 0);
  if (nextBtn) nextBtn.textContent = coachState.stepIdx === COACH_STEPS.length - 1 ? "완료" : "다음";

  // Ensure target is scrolled into view before measuring
  setTimeout(() => {
    if (!coachState.active) return;
    if (step.view === "group" && step.ensureDemoGroupCards) {
      const target = document.querySelector(
        coachState.stepIdx === 7
          ? "#groupActiveCards .ticket-card:first-child"
          : "#groupWaitingCards .ticket-card:first-child"
      );
      if (target && typeof target.scrollIntoView === "function") {
        target.scrollIntoView({ block: "center", behavior: "instant" });
      }
    }
    requestAnimationFrame(() => positionCoachMark(step));
  }, 60);
}

function startCoachMark(force = false) {
  if (state.isKioskFullscreen || state.isDashboardFullscreen) return;
  if (!force) {
    try {
      if (localStorage.getItem(COACH_MARK_STORAGE_KEY) === "1") return;
    } catch {
      return;
    }
  }
  closeModal("pushGuideModal");
  coachState.active = true;
  coachState.stepIdx = 0;
  const layer = document.getElementById("coachMarkLayer");
  if (layer) layer.classList.remove("hidden");

  if (!coachState.resizeBound) {
    coachState.resizeBound = true;
    const reposition = () => {
      if (coachState.active) positionCoachMark(COACH_STEPS[coachState.stepIdx]);
    };
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    document.getElementById("coachSkipBtn")?.addEventListener("click", () => finishCoachMark(true));
    document.getElementById("coachPrevBtn")?.addEventListener("click", () => {
      if (coachState.stepIdx > 0) {
        coachState.stepIdx -= 1;
        renderCoachStep();
      }
    });
    document.getElementById("coachNextBtn")?.addEventListener("click", () => {
      if (coachState.stepIdx < COACH_STEPS.length - 1) {
        coachState.stepIdx += 1;
        renderCoachStep();
      } else {
        finishCoachMark(true);
      }
    });
  }

  renderCoachStep();
}

function finishCoachMark(markSeen = true) {
  coachState.active = false;
  closeRequestModalPreview();
  clearDemoGroupCards();
  const layer = document.getElementById("coachMarkLayer");
  if (layer) layer.classList.add("hidden");
  if (markSeen) {
    try {
      localStorage.setItem(COACH_MARK_STORAGE_KEY, "1");
    } catch {
      /* ignore storage errors */
    }
  }
}

if (!window.__kioskAppBootstrapped) {
  window.__kioskAppBootstrapped = true;
  bootstrap();
}
