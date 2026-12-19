const authMiddleware = async (req, res, next) => {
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
            throw new Error("AUTH_BASE_URL is missing.");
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

        next();
    } catch (error) {
        console.error("Authentication error:", error);

        res.status(500).json({
            success: false,
            message: "Authentication verification failed.",
        });
    }
};

export default authMiddleware;