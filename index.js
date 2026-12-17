
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { connectDB } from "./config.js";

import categoryRoutes from "./routes/categoryRoutes.js";
import productRoutes from "./routes/productRoutes.js";
import creatorRoutes from "./routes/creatorRoutes.js";

dotenv.config();

const app = express();
app.use("/api/creators", creatorRoutes);
app.use(
    cors({
        origin: process.env.CLIENT_URL,
        credentials: true,
    })
);

app.use(express.json());

// API Routes
app.use("/api/categories", categoryRoutes);
app.use("/api/products", productRoutes);

// Server status
app.get("/", (req, res) => {
    res.send("PixelMart Server is Running!");
});

const PORT = process.env.PORT || 5000;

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
