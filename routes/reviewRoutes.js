import express from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../config.js";

const router = express.Router();

// Get reviews for one specific product
router.get("/product/:productId", async (req, res) => {
    try {
        const { productId } = req.params;
        const db = getDB();

        if (!ObjectId.isValid(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
            });
        }

        const reviews = await db.collection("reviews")
            .find({
                productId: {
                    $in: [
                        new ObjectId(productId),
                        productId,
                    ],
                },
                rating: {
                    $gte: 1,
                    $lte: 5,
                },
                comment: {
                    $type: "string",
                    $ne: "",
                },
            })
            .sort({ createdAt: -1 })
            .toArray();

        res.status(200).json({
            success: true,
            data: reviews,
        });

    } catch (error) {
        console.error("Failed to fetch product reviews:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch product reviews",
        });
    }
});

// Get featured customer reviews for homepage
router.get("/featured", async (req, res) => {
    try {
        const db = getDB();

        const reviews = await db.collection("reviews")
            .aggregate([
                {
                    $match: {
                        rating: {
                            $gte: 1,
                            $lte: 5,
                        },
                        comment: {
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
                        createdAt: 1,
                        productName: "$product.name",
                        productImage: "$product.thumbnail",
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