import express from "express";
import { ObjectId } from "mongodb";
import { getCollections } from "../collections.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

// Submit a review for a purchased product
router.post("/product/:productId", authMiddleware, async (req, res) => {
    try {
        const {
            productsCollection,
            ordersCollection,
            reviewsCollection,
        } = getCollections();

        const { productId } = req.params;
        const { rating, comment } = req.body;

        const buyerId = String(req.user.id);

        if (!ObjectId.isValid(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID.",
            });
        }

        const numericRating = Number(rating);

        if (
            !Number.isInteger(numericRating) ||
            numericRating < 1 ||
            numericRating > 5
        ) {
            return res.status(400).json({
                success: false,
                message: "Please select a rating between 1 and 5.",
            });
        }

        if (
            typeof comment !== "string" ||
            !comment.trim() ||
            comment.trim().length > 1000
        ) {
            return res.status(400).json({
                success: false,
                message: "Review must contain between 1 and 1000 characters.",
            });
        }

        const product = await productsCollection.findOne({
            _id: new ObjectId(productId),
            status: "approved",
        });

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found or unavailable.",
            });
        }

        if (String(product.sellerId) === buyerId) {
            return res.status(403).json({
                success: false,
                message: "You cannot review your own product.",
            });
        }

        const paidOrder = await ordersCollection.findOne({
            buyerId,
            paymentStatus: "paid",
            "items.productId": {
                $in: [productId, new ObjectId(productId)],
            },
        });

        if (!paidOrder) {
            return res.status(403).json({
                success: false,
                message: "You must purchase this product before reviewing it.",
            });
        }

        const existingReview = await reviewsCollection.findOne({
            buyerId,
            productId: {
                $in: [new ObjectId(productId), productId],
            },
        });

        if (existingReview) {
            return res.status(409).json({
                success: false,
                message: "You have already reviewed this product.",
            });
        }

        const newReview = {
            productId: new ObjectId(productId),
            buyerId,
            reviewerName: req.user.name || "PixelMart Buyer",
            reviewerImage: req.user.image || "",
            rating: numericRating,
            comment: comment.trim(),
            createdAt: new Date(),
            updatedAt: new Date(),
        };

        const result = await reviewsCollection.insertOne(newReview);

        return res.status(201).json({
            success: true,
            message: "Your review has been submitted successfully!",
            data: {
                _id: result.insertedId,
                ...newReview,
            },
        });

    } catch (error) {
        console.error("Review submission error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to submit your review.",
        });
    }
});


// Edit your own review
router.patch("/:reviewId", authMiddleware, async (req, res) => {
    try {
        const { reviewsCollection } = getCollections();

        const { reviewId } = req.params;
        const { rating, comment } = req.body;

        const buyerId = String(req.user.id);

        if (!ObjectId.isValid(reviewId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid review ID.",
            });
        }

        const numericRating = Number(rating);

        if (
            !Number.isInteger(numericRating) ||
            numericRating < 1 ||
            numericRating > 5
        ) {
            return res.status(400).json({
                success: false,
                message: "Please select a rating between 1 and 5.",
            });
        }

        if (
            typeof comment !== "string" ||
            !comment.trim() ||
            comment.trim().length > 1000
        ) {
            return res.status(400).json({
                success: false,
                message: "Review must contain between 1 and 1000 characters.",
            });
        }

        // Only the review owner can edit it
        const result = await reviewsCollection.updateOne(
            {
                _id: new ObjectId(reviewId),
                buyerId,
            },
            {
                $set: {
                    rating: numericRating,
                    comment: comment.trim(),
                    updatedAt: new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "Review not found or you are not allowed to edit it.",
            });
        }

        const updatedReview = await reviewsCollection.findOne({
            _id: new ObjectId(reviewId),
            buyerId,
        });

        return res.status(200).json({
            success: true,
            message: "Your review has been updated successfully!",
            data: updatedReview,
        });

    } catch (error) {
        console.error("Review update error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update your review.",
        });
    }
});


// Delete your own review
router.delete("/:reviewId", authMiddleware, async (req, res) => {
    try {
        const { reviewsCollection } = getCollections();

        const { reviewId } = req.params;
        const buyerId = String(req.user.id);

        if (!ObjectId.isValid(reviewId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid review ID.",
            });
        }

        // Only the review owner can delete it
        const result = await reviewsCollection.deleteOne({
            _id: new ObjectId(reviewId),
            buyerId,
        });

        if (result.deletedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "Review not found or you are not allowed to delete it.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Your review has been deleted successfully!",
        });

    } catch (error) {
        console.error("Review deletion error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to delete your review.",
        });
    }
});


// Get reviews submitted by the logged-in buyer
router.get("/my-reviews", authMiddleware, async (req, res) => {
    try {
        const { reviewsCollection } = getCollections();
        const buyerId = String(req.user.id);

        const reviews = await reviewsCollection
            .find({ buyerId })
            .sort({ createdAt: -1 })
            .toArray();

        return res.status(200).json({
            success: true,
            count: reviews.length,
            data: reviews,
        });

    } catch (error) {
        console.error("My reviews error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch your reviews.",
        });
    }
});

// Get reviews for the logged-in seller's products
router.get("/seller-reviews", authMiddleware, async (req, res) => {
    try {
        const {
            usersCollection,
            reviewsCollection,
        } = getCollections();

        const sellerId = String(req.user.id);

        // Verify seller role from the database
        const seller = await usersCollection.findOne({
            email: req.user.email,
        });

        if (!seller || seller.role !== "seller") {
            return res.status(403).json({
                success: false,
                message: "Only sellers can access their product reviews.",
            });
        }

        const reviews = await reviewsCollection.aggregate([
            {
                $addFields: {
                    productObjectId: {
                        $convert: {
                            input: "$productId",
                            to: "objectId",
                            onError: null,
                            onNull: null,
                        },
                    },
                },
            },
            {
                $lookup: {
                    from: "products",
                    localField: "productObjectId",
                    foreignField: "_id",
                    as: "product",
                },
            },
            {
                $unwind: "$product",
            },
            {
                $match: {
                    "product.sellerId": sellerId,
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
                $sort: {
                    createdAt: -1,
                },
            },
            {
                $project: {
                    _id: 1,
                    reviewerName: 1,
                    reviewerImage: 1,
                    rating: 1,
                    comment: 1,
                    createdAt: 1,
                    updatedAt: 1,
                    productId: 1,
                    productName: "$product.name",
                    productImage: "$product.thumbnail",
                },
            },
        ]).toArray();

        return res.status(200).json({
            success: true,
            count: reviews.length,
            data: reviews,
        });

    } catch (error) {
        console.error("Seller reviews error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch seller reviews.",
        });
    }
});


// Get reviews for one specific product
router.get("/product/:productId", async (req, res) => {
    try {
        const { productId } = req.params;
        const { reviewsCollection } = getCollections();

        if (!ObjectId.isValid(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
            });
        }

        const reviews = await reviewsCollection
            .find({
                productId: {
                    $in: [new ObjectId(productId), productId],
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

        return res.status(200).json({
            success: true,
            data: reviews,
        });

    } catch (error) {
        console.error("Failed to fetch product reviews:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch product reviews",
        });
    }
});


// Get featured customer reviews for homepage
router.get("/featured", async (req, res) => {
    try {
        const { reviewsCollection } = getCollections();

        const reviews = await reviewsCollection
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

        return res.status(200).json({
            success: true,
            data: reviews,
        });

    } catch (error) {
        console.error("Featured reviews error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch customer reviews.",
        });
    }
});

export default router;