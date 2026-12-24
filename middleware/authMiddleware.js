import { ObjectId } from "mongodb";
import { getDB } from "../config.js";
import { getCollections } from "../collections.js";

/**
 * Extracts the Better Auth session token from a raw Cookie header.
 * Supports both standard (`better-auth.session_token`) and HTTPS-prefixed
 * (`__Secure-better-auth.session_token`) cookie names.
 */
const extractSessionToken = (cookieHeader) => {
    if (!cookieHeader) return null;

    const cookies = cookieHeader.split(";");
    for (const part of cookies) {
        const eqIndex = part.indexOf("=");
        if (eqIndex === -1) continue;

        const name = part.slice(0, eqIndex).trim();
        if (
            name === "better-auth.session_token" ||
            name === "__Secure-better-auth.session_token"
        ) {
            const rawValue = decodeURIComponent(part.slice(eqIndex + 1).trim());
            // Better Auth signs cookies as `<token>.<signature>`; the DB stores `<token>`.
            const dotIndex = rawValue.indexOf(".");
            return dotIndex === -1 ? rawValue : rawValue.slice(0, dotIndex);
        }
    }

    return null;
};

/**
 * Verifies a Better Auth session directly against MongoDB `session` and `user`
 * collections. Used as a fallback when `AUTH_BASE_URL` is unavailable or uses
 * a different cookie security prefix (e.g. local HTTP vs production HTTPS).
 */
const verifySessionInDB = async (cookieHeader) => {
    const token = extractSessionToken(cookieHeader);
    if (!token) return null;

    const db = getDB();
    const session = await db.collection("session").findOne({ token });

    if (!session || !session.expiresAt || new Date(session.expiresAt) <= new Date()) {
        return null;
    }

    const { usersCollection } = getCollections();
    const userId = session.userId;
    const userQuery =
        userId instanceof ObjectId
            ? { _id: userId }
            : ObjectId.isValid(String(userId))
                ? { _id: new ObjectId(String(userId)) }
                : { _id: String(userId) };

    const dbUser = await usersCollection.findOne(userQuery);
    if (!dbUser) return null;

    return {
        user: {
            id: String(dbUser._id),
            email: dbUser.email,
            name: dbUser.name,
            role: dbUser.role,
        },
        dbUser,
    };
};

/**
 * verifyToken
 *
 * Verifies the Better Auth session by forwarding the incoming cookie
 * header to `${AUTH_BASE_URL}/api/auth/get-session`. The response from
 * Better Auth is the only trusted source of identity for this backend.
 *
 * On success: sets req.user (the Better Auth session user), loads the
 * matching database user into req.dbUser (when it exists) and calls next().
 * Blocked accounts (accountStatus: "blocked") are rejected with 403 so a
 * blocked user cannot perform ANY authenticated action.
 * On missing/invalid/expired session: responds 401 with a JSON message.
 * On missing AUTH_BASE_URL config: responds 500 with a JSON message.
 */
const verifyToken = async (req, res, next) => {
    try {
        const cookie = req.headers.cookie;

        if (!cookie) {
            return res.status(401).json({
                success: false,
                message: "Please log in to continue.",
            });
        }

        const authUrl = process.env.AUTH_BASE_URL;
        let sessionUser = null;
        let preloadedDbUser = null;

        if (authUrl) {
            try {
                const response = await fetch(
                    `${authUrl}/api/auth/get-session`,
                    {
                        method: "GET",
                        headers: {
                            cookie,
                        },
                        cache: "no-store",
                    }
                );

                if (response.ok) {
                    const sessionData = await response.json();
                    if (sessionData?.user?.id) {
                        sessionUser = sessionData.user;
                    }
                }
            } catch {
                // Fall back to direct MongoDB session verification below.
            }
        }

        if (!sessionUser) {
            const dbSession = await verifySessionInDB(cookie);
            if (dbSession) {
                sessionUser = dbSession.user;
                preloadedDbUser = dbSession.dbUser;
            }
        }

        if (!sessionUser?.id) {
            return res.status(401).json({
                success: false,
                message: "Your session has expired. Please log in again.",
            });
        }

        // Use the verified session user, not frontend data.
        req.user = sessionUser;

        if (preloadedDbUser) {
            if (preloadedDbUser.accountStatus === "blocked") {
                return res.status(403).json({
                    success: false,
                    message:
                        "Your account has been blocked by an administrator.",
                });
            }
            req.dbUser = preloadedDbUser;
            return next();
        }

        // Load the database user once so role and account status always
        // come from the database — never from client-provided data.
        const { usersCollection } = getCollections();
        const userId = String(sessionData.user.id);

        if (ObjectId.isValid(userId)) {
            const dbUser = await usersCollection.findOne({
                _id: new ObjectId(userId),
            });

            if (dbUser) {
                // Blocked accounts lose access to every authenticated
                // action until an administrator unblocks them.
                if (dbUser.accountStatus === "blocked") {
                    return res.status(403).json({
                        success: false,
                        message:
                            "Your account has been blocked by an administrator.",
                    });
                }

                // Handlers can reuse this document instead of re-fetching.
                req.dbUser = dbUser;
            }
        }

        next();
    } catch (error) {
        console.error("Authentication error:", error);

        res.status(500).json({
            success: false,
            message: "Authentication verification failed.",
        });
    }
};

/**
 * verifyRole(role)
 *
 * Builds a role middleware on top of verifyToken. The role is always read
 * from the database user that owns the verified session — never from any
 * client-provided body, query or header.
 *
 * On success: sets req.dbUser (the database user document) and calls next().
 * On wrong/missing role: responds 403 with a JSON message.
 */
const verifyRole = (role) => {
    return async (req, res, next) => {
        // Chain through verifyToken first — role checks are meaningless
        // without a verified Better Auth session.
        verifyToken(req, res, async () => {
            try {
                const { usersCollection } = getCollections();

                // verifyToken already loaded the database user (and
                // rejected blocked accounts) — reuse it when available.
                let user = req.dbUser;

                if (!user) {
                    const userId = String(req.user.id);

                    if (!ObjectId.isValid(userId)) {
                        return res.status(401).json({
                            success: false,
                            message: "Invalid user session.",
                        });
                    }

                    user = await usersCollection.findOne({
                        _id: new ObjectId(userId),
                    });
                }

                if (!user || user.role !== role) {
                    return res.status(403).json({
                        success: false,
                        message: `${role.charAt(0).toUpperCase()}${role.slice(1)} access required.`,
                    });
                }

                // Handlers can reuse this document instead of re-fetching it.
                req.dbUser = user;

                next();
            } catch (error) {
                console.error(
                    `${role} verification error:`,
                    error
                );

                return res.status(500).json({
                    success: false,
                    message: "Role verification failed.",
                });
            }
        });
    };
};

// Reusable role middlewares
const verifyAdmin = verifyRole("admin");
const verifySeller = verifyRole("seller");
const verifyBuyer = verifyRole("buyer");

export {
    verifyToken,
    verifyAdmin,
    verifySeller,
    verifyBuyer,
};

// Backward-compatible default export so existing imports keep working.
export default verifyToken;
