
import express from "express";
import { getDB } from "../config.js";

const router = express.Router();

// GET: Featured Customer Reviews
router.get("/featured", async (req, res) => {
    try {
        const db = getDB();

        const reviews = await db.collection("reviews")
            .aggregate([
                {
                    $match: {
                        rating: { $gte: 1, $lte: 5 },
                        comment: {
                            $exists: true,
                            $type: "string",
                            $ne: "",
                        },
                    },
                },
                {
                    $lookup: {
                        from: "products",
                        localField: "productId",
                        foreignField: "_id",
                        as: "product",
                    },
                },
                {
                    $unwind: "$product",
                },
                {
                    $match: {
                        "product.status": "approved",
                    },
                },
                {
                    $sort: {
                        createdAt: -1,
                    },
                },
                {
                    $limit: 8,
                },
                {
                    $project: {
                        _id: 1,
                        reviewerName: 1,
                        reviewerImage: 1,
                        rating: 1,
                        comment: 1,
                        productName: "$product.name",
                        productImage: "$product.image",
                    },
                },
            ])
            .toArray();

        res.status(200).json({
            success: true,
            data: reviews,
        });

    } catch (error) {
        console.error("Featured reviews error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch customer reviews.",
        });
    }
});

export default router;
