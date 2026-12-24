import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { connectDB } from "./config.js";
import sellerRoutes from "./routes/sellerRoutes.js";
import categoryRoutes from "./routes/categoryRoutes.js";
import productRoutes from "./routes/productRoutes.js";
import creatorRoutes from "./routes/creatorRoutes.js";
import reviewRoutes from "./routes/reviewRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import stripeWebhookRoutes from "./routes/stripeWebhookRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";

dotenv.config();

const app = express();

// CORS Configuration — CLIENT_URL may list several origins separated by
// commas (e.g. the production frontend plus a preview deployment). Requests
// without an Origin header (server-to-server, health checks) are allowed.
const allowedOrigins = [
    // Always allow local development alongside the configured origins.
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    ...(process.env.CLIENT_URL || "http://localhost:3000")
        .split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter(Boolean),
];

app.use(
    cors({
        origin: (origin, callback) => {
            if (!origin || allowedOrigins.includes(origin)) {
                callback(null, true);
                return;
            }

            callback(new Error(`CORS blocked for origin: ${origin}`));
        },
        credentials: true,
    })
);

// Stripe webhook MUST come before express.json()
app.use("/api/stripe", stripeWebhookRoutes);

// Parse JSON requests
app.use(express.json());

// API Routes
app.use("/api/admin", adminRoutes);
app.use("/api/sellers", sellerRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/products", productRoutes);
app.use("/api/creators", creatorRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/ai", aiRoutes);

// Server Status
app.get("/", (req, res) => {
    res.send("PixelMart Server is Running!");
});

// Unknown API routes answer with JSON — clients never have to parse an
// HTML "Cannot GET ..." page for a missing endpoint.
app.use("/api", (req, res) => {
    res.status(404).json({
        success: false,
        message: "API endpoint not found.",
    });
});

// Global error handler — malformed JSON bodies, CORS rejections and any
// unexpected failure always return JSON instead of an HTML stack page.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
    if (err?.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Invalid JSON body.",
        });
    }

    if (typeof err?.message === "string" && err.message.startsWith("CORS")) {
        return res.status(403).json({
            success: false,
            message: "CORS policy denied this request.",
        });
    }

    console.error("Unhandled request error:", err);

    return res.status(500).json({
        success: false,
        message: "Something went wrong on the server.",
    });
});

const PORT = process.env.PORT || 5000;

// Start Server
const startServer = async () => {
    try {
        await connectDB();

        app.listen(PORT, () => {
            console.log(`PixelMart server is running on port ${PORT}`);
        });
    } catch (error) {
        console.error("Server startup failed:", error);
        process.exit(1);
    }
};

startServer();