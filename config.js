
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

const connectDB = async () => {
    try {
        await client.connect();

        database = client.db("pixelmart");

        await database.command({ ping: 1 });

        console.log("MongoDB connected successfully!");
    } catch (error) {
        console.error("MongoDB connection failed:", error);
        process.exit(1);
    }
};

const getDB = () => {
    if (!database) {
        throw new Error("Database is not connected yet");
    }

    return database;
};

export { connectDB, getDB };
