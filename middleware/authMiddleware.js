import { ObjectId } from "mongodb";
import { getDB, DB_NOT_CONNECTED_MESSAGE } from "../config.js";
import { getCollections } from "../collections.js";

/** How long to wait on Better Auth before falling back to MongoDB. */
const AUTH_SERVICE_TIMEOUT_MS = 5000;

/** errno values that mean "the network could not deliver the request". */
const NETWORK_ERROR_CODES = new Set([
    "ECONNREFUSED",
    "ECONNRESET",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "ENOTFOUND",
    "EAI_AGAIN",
    "ETIMEDOUT",
    "EPIPE",
]);

// Driver errors that mean "the database could not be reached" — the check
// never actually ran, so retrying later is the right advice.
const TRANSIENT_MONGO_ERRORS =
    /^(MongoServerSelection|MongoNetwork|MongoNotConnected|MongoTopologyClosed|MongoExpiredSession)/;

// Driver errors that mean we called the driver wrong or the URI is bad.
// These will fail identically on every attempt, so they must NOT be reported
// as a transient outage.
const PERMANENT_MONGO_ERRORS =
    /^(MongoAPI|MongoInvalidArgument|MongoParse|MongoBSON|MongoRuntime)/;

/**
 * Distinguishes an infrastructure failure from a genuine authentication
 * answer.
 *
 * A database that cannot answer, or an unreachable Better Auth instance, says
 * nothing about whether the caller's session is valid. Reporting those as
 * "your session has expired" would be wrong (and "Try again" would never
 * help), while reporting them as a 401 would stop clients from retrying a
 * condition that is purely transient.
 *
 * Only errors that mean "the check could not be performed" return true here;
 * an expired, missing or malformed session never throws at all — it resolves
 * to null and is handled as a normal 401.
 */
const isInfrastructureError = (error, depth = 0) => {
    if (!error || depth > 3) return false;

    // Raised by getDB() when the connection is missing or has dropped.
    if (error.message === DB_NOT_CONNECTED_MESSAGE) return true;

    if (typeof error.name === "string" && error.name.startsWith("Mongo")) {
        if (PERMANENT_MONGO_ERRORS.test(error.name)) return false;

        // MongoServerError covers "server said no", e.g. the Atlas credentials
        // were rejected — a broken deployment rather than a broken session.
        return TRANSIENT_MONGO_ERRORS.test(error.name) ||
            error.name === "MongoServerError";
    }

    // Our own timeout/abort against the Better Auth endpoint.
    if (error.name === "AbortError" || error.name === "TimeoutError") {
        return true;
    }

    // Transport-level errno, e.g. ECONNREFUSED when the auth service is down.
    if (typeof error.code === "string" && NETWORK_ERROR_CODES.has(error.code)) {
        return true;
    }

    // fetch() reports network failures as `TypeError: fetch failed` and hides
    // the useful part in `cause`; DNS failures arrive as an AggregateError
    // with `errors`. Walk into both, or nothing here would ever match.
    if (error.cause && isInfrastructureError(error.cause, depth + 1)) {
        return true;
    }

    if (Array.isArray(error.errors)) {
        return error.errors.some((entry) =>
            isInfrastructureError(entry, depth + 1)
        );
    }

    return false;
};

/** JSON response for a failure that has nothing to do with the session. */
const respondUnavailable = (res, error) => {
    console.error("Authentication verification unavailable:", error);

    return res.status(503).json({
        success: false,
        message: "The service is temporarily unavailable. Please try again.",
    });
};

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
 * Better Auth is the only trusted source of identity for this backend, with
 * a direct MongoDB session lookup as fallback.
 *
 * On success: sets req.user (the Better Auth session user), loads the
 * matching database user into req.dbUser (when it exists) and calls next().
 * Blocked accounts (accountStatus: "blocked") are rejected with 403 so a
 * blocked user cannot perform ANY authenticated action.
 *
 * Responses:
 *   401  no cookie / no session in Better Auth or MongoDB
 *   403  account blocked
 *   503  the session check could not be performed (database or auth service
 *        unreachable) — the caller's session may still be perfectly valid
 *   500  unexpected failure; the real error is logged server-side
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

        // Failures here are informational only: the MongoDB fallback below is
        // still authoritative, so a slow or dead Better Auth instance must not
        // abort the request. The timeout keeps one hung call from stalling
        // every authenticated request behind it.
        let authServiceError = null;
        // Failures here decide between 503 and 401 — an unreachable database
        // must never be reported to the user as an expired session.
        let dbError = null;

        if (authUrl) {
            const controller = new AbortController();
            const timeout = setTimeout(
                () => controller.abort(),
                AUTH_SERVICE_TIMEOUT_MS
            );

            try {
                const response = await fetch(
                    `${authUrl}/api/auth/get-session`,
                    {
                        method: "GET",
                        headers: {
                            cookie,
                        },
                        cache: "no-store",
                        signal: controller.signal,
                    }
                );

                if (response.ok) {
                    const sessionData = await response.json();
                    if (sessionData?.user?.id) {
                        sessionUser = sessionData.user;
                    }
                }
            } catch (error) {
                // Fall back to direct MongoDB session verification below.
                authServiceError = error;
            } finally {
                clearTimeout(timeout);
            }
        }

        if (!sessionUser) {
            try {
                const dbSession = await verifySessionInDB(cookie);
                if (dbSession) {
                    sessionUser = dbSession.user;
                    preloadedDbUser = dbSession.dbUser;
                }
            } catch (error) {
                // Contained on purpose: without this, a database outage would
                // escape to the outer handler as a generic 500 instead of
                // being told apart from a session that simply doesn't exist.
                dbError = error;
            }
        }

        if (!sessionUser?.id) {
            // The MongoDB fallback is what answers when Better Auth could not
            // produce a user. If IT failed we have no answer at all, and
            // claiming "your session has expired" would be a guess.
            if (dbError) {
                if (isInfrastructureError(dbError)) {
                    return respondUnavailable(res, dbError);
                }

                console.error("Authentication error:", dbError);

                return res.status(500).json({
                    success: false,
                    message: "Authentication verification failed.",
                });
            }

            // Better Auth was unreachable but the database checked the same
            // session token and found nothing — that is a real 401. Keep the
            // cause visible for whoever is debugging the auth service.
            if (authServiceError) {
                console.warn(
                    "Better Auth get-session failed; verified via MongoDB instead:",
                    authServiceError.message
                );
            }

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
        // sessionUser is the verified identity from get-session above
        // (sessionData itself is scoped to that block).
        const { usersCollection } = getCollections();
        const userId = String(sessionUser.id);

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
        // The session was verified but the follow-up lookup failed. If the
        // database is the thing that's broken, say so — the user's session is
        // probably still fine and retrying should work.
        if (isInfrastructureError(error)) {
            return respondUnavailable(res, error);
        }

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
                // Reuse the same rule: a database outage is not a role check
                // that the user failed.
                if (isInfrastructureError(error)) {
                    return respondUnavailable(res, error);
                }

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
