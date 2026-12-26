
import { MongoClient, ServerApiVersion } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

const uri = process.env.MONGODB_URI;

if (!uri) {
    throw new Error("MONGODB_URI is missing from environment variables");
}

const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    },
});

let database;

/**
 * Message thrown by getDB() when a request arrives before (or after) a
 * successful connection. Consumers match on this to tell "the database could
 * not answer" apart from "the session was rejected" — see isInfrastructureError
 * in middleware/authMiddleware.js.
 */
const DB_NOT_CONNECTED_MESSAGE = "Database is not connected yet";

const connectDB = async () => {
    try {
        await client.connect();

        database = client.db("pixelmart");

        await database.command({ ping: 1 });

        console.log("MongoDB connected successfully!");

        await ensureIndexes();
    } catch (error) {
        console.error("MongoDB connection failed:", error);
        throw error;
    }
};

const getDB = () => {
    if (!database) {
        throw new Error(DB_NOT_CONNECTED_MESSAGE);
    }

    return database;
};

/**
 * Idempotently creates indexes for the most frequently queried fields.
 * Field names come from collections.js and the existing route queries:
 *   - products are owned by `sellerId` (a string user id), not sellerEmail
 *   - reviews are owned by `buyerId`, there is no userId field
 *   - orders have no plain `status` field; they use paymentStatus/orderStatus
 * Failures are logged but never crash startup.
 */
const ensureIndexes = async () => {
    try {
        const db = client.db("pixelmart");

        await Promise.all([
            // Approved product listings (public explore page)
            db.collection("products").createIndexes([
                { key: { status: 1, createdAt: -1 } },
                { key: { status: 1, totalSales: -1 } },
                { key: { status: 1, category: 1 } },
                { key: { status: 1, price: 1 } },
                { key: { sellerId: 1 } },
            ]),

            // Buyer orders and order history
            db.collection("orders").createIndexes([
                { key: { buyerEmail: 1 } },
                { key: { buyerId: 1 } },
                { key: { paymentStatus: 1, createdAt: -1 } },
            ]),

            // User lookups for auth/role checks and admin search
            db.collection("user").createIndexes([
                { key: { email: 1 } },
                { key: { role: 1 } },
            ]),

            // Review lookups by product and by reviewer
            db.collection("reviews").createIndexes([
                { key: { productId: 1 } },
                { key: { buyerId: 1 } },
            ]),
        ]);

        console.log("MongoDB indexes ensured.");
    } catch (error) {
        console.error("Index creation failed (continuing anyway):", error.message);
    }
};

export { connectDB, getDB, ensureIndexes, DB_NOT_CONNECTED_MESSAGE };
