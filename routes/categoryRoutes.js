
import express from "express";
import { getCollections } from "../collections.js";

const router = express.Router();

// Get all active categories
router.get("/", async (req, res) => {
    try {
        const { categoriesCollection } = getCollections();

        const categories = await categoriesCollection
            .find({ isActive: true })
            .sort({ name: 1 })
            .toArray();

        res.status(200).json({
            success: true,
            categories,
        });
    } catch (error) {
        console.error("Failed to fetch categories:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch categories",
        });
    }
});

export default router;

