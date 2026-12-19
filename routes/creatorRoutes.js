
import express from "express";
import { getCollections } from "../collections.js";

const router = express.Router();

// Shared aggregation pipeline for creators
const getCreatorsPipeline = (limit = null) => {
    const pipeline = [
        {
            $match: {
                status: "approved",
                sellerId: {
                    $exists: true,
                    $ne: null,
                },
            },
        },
        {
            $group: {
                _id: "$sellerId",

                name: {
                    $max: "$sellerName",
                },

                image: {
                    $max: {
                        $cond: [
                            {
                                $and: [
                                    {
                                        $ne: ["$sellerImage", null],
                                    },
                                    {
                                        $ne: ["$sellerImage", ""],
                                    },
                                ],
                            },
                            "$sellerImage",
                            null,
                        ],
                    },
                },

                publishedProducts: {
                    $sum: 1,
                },
            },
        },
        {
            $sort: {
                publishedProducts: -1,
                name: 1,
            },
        },
    ];

    if (limit !== null) {
        pipeline.push({
            $limit: limit,
        });
    }

    pipeline.push({
        $project: {
            _id: 0,
            sellerId: "$_id",
            name: 1,
            image: 1,
            publishedProducts: 1,
        },
    });

    return pipeline;
};

// Get 4 featured creators for homepage
router.get("/", async (req, res) => {
    try {
        const { productsCollection } = getCollections();

        const creators = await productsCollection
            .aggregate(getCreatorsPipeline(4))
            .toArray();

        res.status(200).json({
            success: true,
            creators,
        });

    } catch (error) {
        console.error("Failed to fetch featured creators:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch featured creators",
        });
    }
});

// Get all creators for Explore Creators page
router.get("/all", async (req, res) => {
    try {
        const { productsCollection } = getCollections();

        const creators = await productsCollection
            .aggregate(getCreatorsPipeline())
            .toArray();

        res.status(200).json({
            success: true,
            creators,
        });

    } catch (error) {
        console.error("Failed to fetch all creators:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch creators",
        });
    }
});

// Get individual creator profile and their products
router.get("/:sellerId", async (req, res) => {
    try {
        const { productsCollection } = getCollections();
        const { sellerId } = req.params;

        const products = await productsCollection
            .find({
                sellerId,
                status: "approved",
            })
            .sort({
                createdAt: -1,
            })
            .toArray();

        if (products.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Creator or products not found",
            });
        }

        const creator = {
            sellerId,
            name: products[0].sellerName,
            image:
                products.find(
                    (product) =>
                        product.sellerImage &&
                        product.sellerImage.trim() !== ""
                )?.sellerImage || null,
            publishedProducts: products.length,
        };

        res.status(200).json({
            success: true,
            creator,
            products,
        });

    } catch (error) {
        console.error("Failed to fetch creator profile:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch creator profile",
        });
    }
});

export default router;
