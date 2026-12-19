import { getIronSession } from "iron-session";
import { getPasswordFingerprint, safeCompare } from "../lib/crypto.server";

export interface SessionData {
    isLoggedIn: boolean;
    username?: string;
}

export interface ShareAccessSessionData {
    unlocked?: Record<string, string>;
}

const MAX_UNLOCKED_SLUGS = 30;

export const getSession = async (request: Request, env: Env) => {
    const response = new Response();
    const isHttps = new URL(request.url).protocol === "https:";
    const session = await getIronSession<SessionData>(request, response, {
        password: env.SESSION_SECRET,
        cookieName: "edge_note_session",
        cookieOptions: {
            secure: isHttps,
            httpOnly: true,
            sameSite: "lax",
            path: "/",
        },
    });

    // Attach response to session for commitSession to access headers
    // Using defineProperty to make it non-enumerable
    Object.defineProperty(session, "response", {
        value: response,
        enumerable: false,
        writable: false,
        configurable: true,
    });

    return session;
}

export const commitSession = async (session: any) => {
    await session.save();
    const response = session.response as Response;
    return response.headers.get("set-cookie");
}

export const destroySession = async (session: any) => {
    session.destroy();
    await session.save();
    const response = session.response as Response;
    return response.headers.get("set-cookie");
}

export const requireAuth = async (request: Request, env: Env) => {
    const session = await getSession(request, env);
    if (!session.isLoggedIn) {
        throw new Response(null, {
            status: 302,
            headers: { Location: "/login" },
        });
    }
    return session;
}

/**
 * Separate viewer cookie for password-protected shared notes.
 * Never grants owner/admin access.
 */
export const getShareAccessSession = async (request: Request, env: Env) => {
    const response = new Response();
    const isHttps = new URL(request.url).protocol === "https:";
    const session = await getIronSession<ShareAccessSessionData>(request, response, {
        password: env.SESSION_SECRET,
        cookieName: "edge_note_share_access",
        cookieOptions: {
            secure: isHttps,
            httpOnly: true,
            sameSite: "lax",
            path: "/",
        },
    });

    Object.defineProperty(session, "response", {
        value: response,
        enumerable: false,
        writable: false,
        configurable: true,
    });

    return session;
};

export const hasShareAccess = (
    session: ShareAccessSessionData,
    slug: string,
    sharePasswordHash: string
): boolean => {
    const savedFingerprint = session.unlocked?.[slug];
    if (!savedFingerprint) return false;
    const currentFingerprint = getPasswordFingerprint(sharePasswordHash);
    return safeCompare(savedFingerprint, currentFingerprint);
};

export const grantShareAccess = async (
    session: any,
    slug: string,
    sharePasswordHash: string
): Promise<string | null> => {
    const current: Record<string, string> = { ...(session.unlocked || {}) };
    delete current[slug];
    current[slug] = getPasswordFingerprint(sharePasswordHash);

    // Keep cookie size bounded
    const keys = Object.keys(current);
    if (keys.length > MAX_UNLOCKED_SLUGS) {
        for (const oldKey of keys.slice(0, keys.length - MAX_UNLOCKED_SLUGS)) {
            delete current[oldKey];
        }
    }

    session.unlocked = current;
    await session.save();
    const response = session.response as Response;
    return response.headers.get("set-cookie");
};
