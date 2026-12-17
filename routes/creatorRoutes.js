
import express from "express";
import { getCollections } from "../collections.js";

const router = express.Router();

// Get featured creators based on their approved products
router.get("/", async (req, res) => {
    try {
        const { productsCollection } = getCollections();

        const creators = await productsCollection.aggregate([
            {
                $match: {
                    status: "approved",
                    sellerId: { $exists: true, $ne: null },
                },
            },
            {
                $group: {
                    _id: "$sellerId",
                    name: { $first: "$sellerName" },
                    image: { $first: "$sellerImage" },
                    publishedProducts: { $sum: 1 },
                },
            },
            {
                $sort: {
                    publishedProducts: -1,
                },
            },
            {
                $limit: 8,
            },
            {
                $project: {
                    _id: 0,
                    sellerId: "$_id",
                    name: 1,
                    image: 1,
                    publishedProducts: 1,
                },
            },
        ]).toArray();

        res.status(200).json({
            success: true,
            creators,
        });
    } catch (error) {
        console.error("Failed to fetch creators:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch creators",
        });
    }
});

export default router;
