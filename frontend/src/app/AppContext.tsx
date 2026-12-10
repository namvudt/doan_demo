import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CheckCircle2, X, XCircle } from "lucide-react";
import { HttpApi } from "../api/http";
import {
  ProductApi,
  type Account,
  type AccountAuth,
  type HeritageFavorite,
} from "../api/product";
import { ApiError, type BackendApi } from "../api/contracts";
import type {
  CapabilitiesView,
  RunView,
  SampleView,
  SessionView,
} from "../api/schema";
import { usePreview } from "../preview/PreviewProvider";

export type FrontendMode = "preview" | "api";
type Toast = { id: number; text: string; kind: "success" | "error" };

type AppContextValue = {
  mode: FrontendMode;
  switchMode(mode: FrontendMode): void;
  api: BackendApi;
  product: ProductApi;
  account: Account | null;
  loginAccount(email: string, password: string): Promise<void>;
  registerAccount(name: string, email: string, password: string): Promise<void>;
  updateAccountName(name: string): Promise<void>;
  changeAccountPassword(currentPassword: string, newPassword: string): Promise<void>;
  heritageFavorites: HeritageFavorite[];
  heritageFavoritesLoading: boolean;
  heritageFavoritesError: string;
  refreshHeritageFavorites(): Promise<void>;
  setHeritageFavorite(id: string, saved: boolean): Promise<void>;
  allowLiveModelCalls: boolean;
  liveModelConsent: boolean;
  restoringIdentity: boolean;
  apiSession: SessionView | null;
  capabilities: CapabilitiesView | null;
  capabilitiesError: string;
  refreshCapabilities(): Promise<void>;
  createGuestSession(label: string): Promise<void>;
  attachGuestToken(token: string): Promise<void>;
  logoutApiSession(): Promise<void>;
  apiSamples: SampleView[];
  apiSamplesLoading: boolean;
  apiSamplesError: string;
  refreshApiSamples(): Promise<void>;
  savedRuns: RunView[];
  savedRunsLoading: boolean;
  savedRunsError: string;
  refreshSavedRuns(): Promise<void>;
  notify(text: string, kind?: "success" | "error"): void;
};

const AppContext = createContext<AppContextValue | null>(null);
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api/v1";
const SESSION_KEY = `heritage.session.v1:${API_BASE_URL}`;
const REFRESH_BEFORE_MS = 60_000;
const REFRESH_RETRY_MS = 30_000;
type StoredIdentity = { kind: "account" | "guest"; token: string };

function readIdentity(): StoredIdentity | null {
  try {
    const saved = JSON.parse(
      window.sessionStorage.getItem(SESSION_KEY) || "null",
    );
    if (
      (saved?.kind === "account" || saved?.kind === "guest") &&
      typeof saved.token === "string" &&
      saved.token
    )
      return saved;
  } catch {
    // The app can still authenticate in memory if storage is disabled.
  }
  return null;
}

function saveIdentity(identity?: StoredIdentity) {
  try {
    if (identity)
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(identity));
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Storage failures must not interrupt the active session.
  }
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("AppProvider is missing");
  return value;
}

function messageOf(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason.message : fallback;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const preview = usePreview();
  const defaultMode: FrontendMode =
    import.meta.env.VITE_FRONTEND_MODE === "preview" ? "preview" : "api";
  const [mode, setMode] = useState<FrontendMode>(defaultMode);
  const [savedIdentity] = useState(() =>
    defaultMode === "api" ? readIdentity() : null,
  );
  const [restoringIdentity, setRestoringIdentity] = useState(
    Boolean(savedIdentity),
  );
  const restoreStarted = useRef(false);
  const pendingGuest = useRef<Promise<void> | null>(null);
  const allowLiveModelCalls =
    import.meta.env.VITE_ALLOW_LIVE_MODEL_CALLS !== "false";
  const [liveModelConsent, setLiveConsentState] = useState(false);
  const api = useMemo(
    () =>
      new HttpApi({
        baseUrl: API_BASE_URL,
        timeoutMs: Number(import.meta.env.VITE_API_TIMEOUT_MS) || 30_000,
        allowLiveModelCalls,
      }),
    [allowLiveModelCalls],
  );
  const setLiveModelConsent = useCallback(
    (consented: boolean) => {
      const allowed = allowLiveModelCalls && consented;
      api.setLiveModelConsent(allowed);
      setLiveConsentState(allowed);
    },
    [allowLiveModelCalls, api],
  );
  const [apiSession, setApiSession] = useState<SessionView | null>(null);
  const product = useMemo(() => new ProductApi(API_BASE_URL), []);
  const setSessionToken = useCallback(
    (token?: string) => {
      api.setAccessToken(token);
      product.setAccessToken(token);
      setLiveModelConsent(Boolean(token));
    },
    [api, product, setLiveModelConsent],
  );
  const [account, setAccount] = useState<Account | null>(null);
  const [heritageFavorites, setHeritageFavorites] = useState<
    HeritageFavorite[]
  >([]);
  const [heritageFavoritesLoading, setHeritageFavoritesLoading] =
    useState(false);
  const [heritageFavoritesError, setHeritageFavoritesError] = useState("");
  const refreshToken = useRef<string | undefined>(undefined);
  const pendingAccountRefresh = useRef<Promise<void> | null>(null);
  const signingOut = useRef(false);
  const changingPassword = useRef(false);
  const identityEpoch = useRef(0);
  const [capabilities, setCapabilities] = useState<CapabilitiesView | null>(
    null,
  );
  const [capabilitiesError, setCapabilitiesError] = useState("");
  const [apiSamples, setApiSamples] = useState<SampleView[]>([]);
  const [apiSamplesLoading, setApiSamplesLoading] = useState(false);
  const [apiSamplesError, setApiSamplesError] = useState("");
  const [savedRuns, setSavedRuns] = useState<RunView[]>([]);
  const [savedRunsLoading, setSavedRunsLoading] = useState(false);
  const [savedRunsError, setSavedRunsError] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextToast = useRef(1);

  const notify = useCallback(
    (text: string, kind: "success" | "error" = "success") => {
      const id = nextToast.current++;
      setToasts((current) => [...current, { id, text, kind }].slice(-3));
      window.setTimeout(
        () => setToasts((current) => current.filter((item) => item.id !== id)),
        5_500,
      );
    },
    [],
  );

  const refreshCapabilities = useCallback(async () => {
    setCapabilitiesError("");
    try {
      setCapabilities(await api.capabilities());
    } catch (reason) {
      setCapabilities(null);
      setCapabilitiesError(
        messageOf(reason, "Không xác minh được capability của backend."),
      );
    }
  }, [api]);

  const refreshApiSamples = useCallback(async () => {
    if (mode !== "api") return;
    setApiSamplesLoading(true);
    setApiSamplesError("");
    try {
      setApiSamples((await api.samples()).items);
    } catch (reason) {
      setApiSamples([]);
      setApiSamplesError(
        messageOf(reason, "Không tải được sample từ backend."),
      );
    } finally {
      setApiSamplesLoading(false);
    }
  }, [api, mode]);

  const refreshSavedRuns = useCallback(async () => {
    if (mode !== "api" || !apiSession) {
      setSavedRuns([]);
      return;
    }
    setSavedRunsLoading(true);
    setSavedRunsError("");
    const epoch = identityEpoch.current;
    try {
      const page = await api.runs({ saved_only: true, limit: 100 });
      if (epoch === identityEpoch.current) setSavedRuns(page.items);
    } catch (reason) {
      if (epoch === identityEpoch.current) {
        setSavedRuns([]);
        setSavedRunsError(messageOf(reason, "Không tải được run đã đánh dấu."));
      }
    } finally {
      if (epoch === identityEpoch.current) setSavedRunsLoading(false);
    }
  }, [api, apiSession, mode]);

  const accountId = account?.account_id;
  const refreshHeritageFavorites = useCallback(async () => {
    if (mode !== "api" || !accountId) {
      setHeritageFavorites([]);
      return;
    }
    setHeritageFavoritesLoading(true);
    setHeritageFavoritesError("");
    const epoch = identityEpoch.current;
    try {
      const page = await product.favorites();
      if (epoch === identityEpoch.current) setHeritageFavorites(page.items);
    } catch (reason) {
      if (epoch === identityEpoch.current)
        setHeritageFavoritesError(
          messageOf(reason, "Không tải được di sản yêu thích."),
        );
    } finally {
      if (epoch === identityEpoch.current) setHeritageFavoritesLoading(false);
    }
  }, [accountId, mode, product]);
  useEffect(() => {
    void refreshHeritageFavorites();
  }, [refreshHeritageFavorites]);
  const setHeritageFavorite = useCallback(
    async (id: string, saved: boolean) => {
      if (!accountId) throw new Error("Hãy đăng nhập tài khoản để lưu di sản.");
      const epoch = identityEpoch.current;
      const result = await product.favorite(id, saved);
      if (epoch !== identityEpoch.current) return;
      setHeritageFavorites((current) =>
        result
          ? [result, ...current.filter((item) => item.heritage_id !== id)]
          : current.filter((item) => item.heritage_id !== id),
      );
    },
    [accountId, product],
  );

  useEffect(() => {
    if (mode !== "api") return;
    void refreshCapabilities();
    void refreshApiSamples();
  }, [mode, refreshApiSamples, refreshCapabilities]);
  useEffect(() => {
    void refreshSavedRuns();
  }, [refreshSavedRuns]);

  const attachGuestToken = useCallback(
    async (token: string) => {
      identityEpoch.current += 1;
      setSessionToken(token);
      refreshToken.current = undefined;
      saveIdentity();
      setAccount(null);
      setHeritageFavorites([]);
      try {
        const session = await api.currentSession();
        setApiSession(session);
        if (capabilities?.features?.accounts) {
          const current = await product.me().catch(() => null);
          setAccount(current);
        }
        saveIdentity({ kind: "guest", token });
        notify("Đã mở phiên khách.");
      } catch (reason) {
        setSessionToken();
        setApiSession(null);
        throw reason;
      }
    },
    [api, product, capabilities, notify, setSessionToken],
  );

  const createGuestSession = useCallback(
    (label: string) => {
      if (pendingGuest.current) return pendingGuest.current;
      const epoch = identityEpoch.current;
      const request = (async () => {
        const currentCapabilities = capabilities || (await api.capabilities());
        setCapabilities(currentCapabilities);
        if (currentCapabilities.session_bootstrap_required)
          throw new Error("Hãy đăng nhập hoặc dùng mã phiên khách đã cấp.");
        const created = await api.createSession({ label });
        if (epoch !== identityEpoch.current) return;
        identityEpoch.current += 1;
        setSessionToken(created.access_token);
        refreshToken.current = undefined;
        setAccount(null);
        setHeritageFavorites([]);
        setSavedRuns([]);
        setApiSession({
          session_id: created.session_id,
          expires_at: created.expires_at,
          label,
        });
        saveIdentity({ kind: "guest", token: created.access_token });
      })().finally(() => {
        if (pendingGuest.current === request) pendingGuest.current = null;
      });
      pendingGuest.current = request;
      return request;
    },
    [api, capabilities, setSessionToken],
  );

  const clearApiIdentity = useCallback(() => {
    identityEpoch.current += 1;
    setSessionToken();
    refreshToken.current = undefined;
    pendingAccountRefresh.current = null;
    saveIdentity();
    setAccount(null);
    setHeritageFavorites([]);
    setHeritageFavoritesLoading(false);
    setHeritageFavoritesError("");
    setApiSession(null);
    setSavedRuns([]);
    setSavedRunsLoading(false);
    setSavedRunsError("");
  }, [setSessionToken]);

  const applyAccountSession = useCallback(
    (issued: AccountAuth, renewal = false) => {
      if (!renewal) {
        identityEpoch.current += 1;
        setHeritageFavorites([]);
        setSavedRuns([]);
      }
      setSessionToken(issued.access_token);
      refreshToken.current = issued.refresh_token;
      saveIdentity({ kind: "account", token: issued.refresh_token });
      setAccount((current) =>
        renewal && current && current.version > issued.account.version
          ? current
          : issued.account,
      );
      setApiSession({
        session_id: issued.session_id,
        label: issued.account.display_name,
        expires_at: issued.expires_at,
      });
    },
    [setSessionToken],
  );
  useEffect(() => {
    if (mode !== "api" || !savedIdentity || restoreStarted.current) return;
    restoreStarted.current = true;
    const epoch = identityEpoch.current;
    void (async () => {
      try {
        if (savedIdentity.kind === "account") {
          const issued = await product.refresh(savedIdentity.token);
          if (epoch === identityEpoch.current) applyAccountSession(issued);
        } else {
          setSessionToken(savedIdentity.token);
          const session = await api.currentSession();
          if (epoch === identityEpoch.current) setApiSession(session);
        }
      } catch (reason) {
        if (epoch === identityEpoch.current) {
          setSessionToken();
          if (
            reason instanceof ApiError &&
            [400, 401, 403, 422].includes(reason.status)
          )
            saveIdentity();
        }
      } finally {
        setRestoringIdentity(false);
      }
    })();
  }, [api, applyAccountSession, mode, product, savedIdentity, setSessionToken]);
  const accountSessionExpiry = apiSession?.expires_at;
  useEffect(() => {
    if (mode !== "api" || !accountId || !accountSessionExpiry) return;

    const epoch = identityEpoch.current;
    let nextAttemptAt = Date.parse(accountSessionExpiry) - REFRESH_BEFORE_MS;
    let timer: number | undefined;
    let active = true;

    function canRenew() {
      return active && epoch === identityEpoch.current && !signingOut.current;
    }

    function schedule() {
      window.clearTimeout(timer);
      if (canRenew() && document.visibilityState === "visible") {
        timer = window.setTimeout(renew, Math.max(0, nextAttemptAt - Date.now()));
      }
    }

    function renew() {
      const token = refreshToken.current;
      if (
        !token ||
        !canRenew() ||
        document.visibilityState !== "visible" ||
        pendingAccountRefresh.current
      )
        return;
      if (changingPassword.current) {
        nextAttemptAt = Date.now() + REFRESH_RETRY_MS;
        schedule();
        return;
      }

      const request = product
        .refresh(token)
        .then((issued) => {
          if (epoch === identityEpoch.current) applyAccountSession(issued, true);
        })
        .catch((reason: unknown) => {
          if (!canRenew()) return;
          if (reason instanceof ApiError && [401, 403].includes(reason.status)) {
            clearApiIdentity();
            notify("Vui lòng đăng nhập lại để tiếp tục.", "error");
            return;
          }
          nextAttemptAt = Date.now() + REFRESH_RETRY_MS;
          schedule();
        })
        .finally(() => {
          if (pendingAccountRefresh.current === request)
            pendingAccountRefresh.current = null;
        });
      pendingAccountRefresh.current = request;
    }

    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [
    accountId,
    accountSessionExpiry,
    applyAccountSession,
    clearApiIdentity,
    mode,
    notify,
    product,
  ]);

  const loginAccount = useCallback(
    async (email: string, password: string) => {
      applyAccountSession(await product.login(email, password));
      notify("Đã đăng nhập.");
    },
    [applyAccountSession, notify, product],
  );
  const registerAccount = useCallback(
    async (name: string, email: string, password: string) => {
      await product.register(name, email, password);
      await loginAccount(email, password);
    },
    [loginAccount, product],
  );
  const updateAccountName = useCallback(
    async (name: string) => {
      if (!account) throw new Error("Hãy đăng nhập tài khoản.");
      const epoch = identityEpoch.current;
      if (pendingAccountRefresh.current) await pendingAccountRefresh.current;
      if (epoch !== identityEpoch.current) throw new Error("Hãy đăng nhập lại.");
      const updated = await product.profile(name, account.version);
      if (epoch !== identityEpoch.current) return;
      setAccount(updated);
      setApiSession((current) =>
        current ? { ...current, label: updated.display_name } : current,
      );
    },
    [account, product],
  );
  const changeAccountPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!account || signingOut.current)
        throw new ApiError("Hãy đăng nhập lại.", 401, "AUTH_REQUIRED");
      if (changingPassword.current)
        throw new ApiError("Đang đổi mật khẩu.", 409, "PASSWORD_CHANGE_PENDING");

      const epoch = identityEpoch.current;
      changingPassword.current = true;
      try {
        if (pendingAccountRefresh.current) await pendingAccountRefresh.current;
        if (epoch !== identityEpoch.current)
          throw new ApiError("Hãy đăng nhập lại.", 401, "AUTH_REQUIRED");
        await product.changePassword(currentPassword, newPassword);
        if (epoch === identityEpoch.current) {
          clearApiIdentity();
          notify("Đã đổi mật khẩu. Hãy đăng nhập lại.");
        }
      } finally {
        changingPassword.current = false;
      }
    },
    [account, clearApiIdentity, notify, product],
  );

  const logoutApiSession = useCallback(async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    try {
      if (pendingAccountRefresh.current) await pendingAccountRefresh.current;
      if (apiSession) await api.revokeCurrentSession();
    } finally {
      clearApiIdentity();
      signingOut.current = false;
    }
    notify(account ? "Đã đăng xuất." : "Đã kết thúc phiên khách.");
  }, [api, apiSession, account, clearApiIdentity, notify]);

  const switchMode = useCallback(
    (next: FrontendMode) => {
      if (next === mode) return;
      clearApiIdentity();
      setRestoringIdentity(false);
      setCapabilities(null);
      setCapabilitiesError("");
      setApiSamples([]);
      if (next === "api") {
        preview.logout();
        sessionStorage.removeItem("heritage.ui-preview.runs.v1");
      }
      setMode(next);
    },
    [clearApiIdentity, mode, preview],
  );

  const value: AppContextValue = {
    mode,
    switchMode,
    api,
    product,
    account,
    loginAccount,
    registerAccount,
    updateAccountName,
    changeAccountPassword,
    heritageFavorites,
    heritageFavoritesLoading,
    heritageFavoritesError,
    refreshHeritageFavorites,
    setHeritageFavorite,
    allowLiveModelCalls,
    liveModelConsent,
    restoringIdentity,
    apiSession,
    capabilities,
    capabilitiesError,
    refreshCapabilities,
    createGuestSession,
    attachGuestToken,
    logoutApiSession,
    apiSamples,
    apiSamplesLoading,
    apiSamplesError,
    refreshApiSamples,
    savedRuns,
    savedRunsLoading,
    savedRunsError,
    refreshSavedRuns,
    notify,
  };
  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <div
            className={`toast ${toast.kind}`}
            role={toast.kind === "error" ? "alert" : "status"}
            key={toast.id}
          >
            {toast.kind === "error" ? (
              <XCircle size={18} />
            ) : (
              <CheckCircle2 size={18} />
            )}
            <span>{toast.text}</span>
            <button
              aria-label="Đóng thông báo"
              onClick={() =>
                setToasts((current) =>
                  current.filter((item) => item.id !== toast.id),
                )
              }
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}
