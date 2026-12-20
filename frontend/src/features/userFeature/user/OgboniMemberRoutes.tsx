import { getApiBaseUrl, getBearerAuthHeaders, getStoredAuthToken, removeStoredAuthToken, removeSessionScopedValue } from "../../../utils/authStorage";
import { createContext, useContext, useEffect, useState } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";

export interface AuthorizedOgboniMember {
  _id: string;
  username?: string;
  email?: string;
  fullName?: string;
  photo?: string;
  phoneNumber?: string;
  gender?: string;
  dateOfBirth?: string;
  occupation?: string;
  chiefTitle?: string;
  state?: string;
  lga?: string;
  city?: string;
  address?: string;
  approved: true;
}

type SessionState =
  | { status: "loading"; path: string }
  | { status: "unauthorized"; path: string }
  | { status: "error"; path: string }
  | {
      status: "ready";
      path: string;
      member: AuthorizedOgboniMember;
    };

const MemberSessionContext = createContext<AuthorizedOgboniMember | null>(null);

export const useAuthorizedOgboniMember = () =>
  useContext(MemberSessionContext);

const clearStoredMemberProfile = () => {
  try {
    removeSessionScopedValue("ogboniMember");
  } catch {
    // The server-verified profile remains in component state.
  }
};

const clearStoredMemberSession = () => {
  clearStoredMemberProfile();

  try {
    removeStoredAuthToken("ogboniToken");
  } catch {
    // Access remains denied when browser storage is unavailable.
  }
};

const OgboniMemberRoutes = () => {
  const location = useLocation();
  const [retry, setRetry] = useState(0);
  const [session, setSession] = useState<SessionState>({
    status: "loading",
    path: location.pathname,
  });

  useEffect(() => {
    const path = location.pathname;
    const token = getStoredAuthToken("ogboniToken");

    const controller = new AbortController();
    setSession({ status: "loading", path });

    const verifyMemberSession = async () => {
      try {
        const makeSessionRequest = (includeBearer: boolean) => fetch(
          `${getApiBaseUrl()}/ogboni/session`,
          {
            headers: {
              Accept: "application/json",
              ...(includeBearer ? getBearerAuthHeaders("ogboniToken") : {}),
            },
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
          },
        );

        let response = await makeSessionRequest(false);
        let usedBearerFallback = false;
        if (
          (response.status === 401 || response.status === 403) &&
          token
        ) {
          usedBearerFallback = true;
          response = await makeSessionRequest(true);
        }

        if (response.status === 401 || response.status === 403) {
          clearStoredMemberSession();
          setSession({ status: "unauthorized", path });
          return;
        }

        if (!response.ok) {
          throw new Error("Member session verification failed.");
        }

        const data = await response.json();
        const member = data?.member as AuthorizedOgboniMember | undefined;

        if (
          data?.success !== true ||
          !member ||
          typeof member._id !== "string" ||
          member.approved !== true
        ) {
          clearStoredMemberSession();
          setSession({ status: "unauthorized", path });
          return;
        }

        clearStoredMemberProfile();
        if (!usedBearerFallback) {
          removeStoredAuthToken("ogboniToken");
        }

        setSession({ status: "ready", path, member });
      } catch {
        if (!controller.signal.aborted) {
          setSession({ status: "error", path });
        }
      }
    };

    void verifyMemberSession();

    return () => controller.abort();
  }, [location.pathname, retry]);

  if (session.path !== location.pathname || session.status === "loading") {
    return (
      <main className="min-h-screen bg-purple-950 flex items-center justify-center">
        <div className="text-center text-white" role="status" aria-live="polite">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-white/30 border-t-yellow-400" />
          <p className="text-sm font-medium">Verifying member access...</p>
        </div>
      </main>
    );
  }

  if (session.status === "unauthorized") {
    return (
      <Navigate
        to="/ogboni-membership-check"
        replace
        state={{ from: location.pathname }}
      />
    );
  }

  if (session.status === "error") {
    return (
      <main className="min-h-screen bg-purple-950 flex items-center justify-center px-4 py-12">
        <section className="w-full max-w-lg rounded-2xl bg-white p-8 text-center shadow-xl">
          <h1 className="text-2xl font-bold text-purple-950">
            Unable to verify member access
          </h1>
          <p className="mt-3 text-gray-600">
            Your member session could not be verified. Please try again.
          </p>
          <button
            type="button"
            onClick={() => setRetry((value) => value + 1)}
            className="mt-6 rounded-lg bg-purple-900 px-6 py-3 font-semibold text-white hover:bg-purple-800"
          >
            Retry verification
          </button>
          <div className="mt-4">
            <Link
              to="/ogboni-membership-check"
              className="text-sm font-medium text-purple-900 underline"
            >
              Return to membership check
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <MemberSessionContext.Provider value={session.member}>
      <Outlet />
    </MemberSessionContext.Provider>
  );
};

export default OgboniMemberRoutes;
