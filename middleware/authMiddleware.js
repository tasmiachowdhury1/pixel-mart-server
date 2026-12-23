import { ObjectId } from "mongodb";
import { getCollections } from "../collections.js";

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

        if (!authUrl) {
            console.error("AUTH_BASE_URL is missing.");

            return res.status(500).json({
                success: false,
                message: "Authentication verification failed.",
            });
        }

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

        if (!response.ok) {
            return res.status(401).json({
                success: false,
                message: "Unable to verify your session.",
            });
        }

        const sessionData = await response.json();

        if (!sessionData?.user?.id) {
            return res.status(401).json({
                success: false,
                message: "Your session has expired. Please log in again.",
            });
        }

        // Use the user returned by Better Auth, not frontend data.
        req.user = sessionData.user;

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
