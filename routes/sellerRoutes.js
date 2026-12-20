import express from "express";
import { ObjectId } from "mongodb";
import { getCollections } from "../collections.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

// Get seller dashboard overview
router.get("/overview", authMiddleware, async (req, res) => {
    try {
        const {
            usersCollection,
            productsCollection,
            ordersCollection,
        } = getCollections();

        const userId = String(req.user.id);

        if (!ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        // Verify the user's seller role from the database
        const user = await usersCollection.findOne({
            _id: new ObjectId(userId),
        });

        if (!user || user.role !== "seller") {
            return res.status(403).json({
                success: false,
                message: "Seller access required.",
            });
        }

        // Get product statistics
        const [
            totalProducts,
            publishedProducts,
            pendingProducts,
            ratingResult,
            salesResult,
        ] = await Promise.all([
            productsCollection.countDocuments({
                sellerId: userId,
            }),

            productsCollection.countDocuments({
                sellerId: userId,
                status: "approved",
            }),

            productsCollection.countDocuments({
                sellerId: userId,
                status: "pending",
            }),

            productsCollection.aggregate([
                {
                    $match: {
                        sellerId: userId,
                        status: "approved",
                        averageRating: { $type: "number" },
                    },
                },
                {
                    $group: {
                        _id: null,
                        averageRating: {
                            $avg: "$averageRating",
                        },
                    },
                },
            ]).toArray(),

            // Calculate sales from paid orders only
            ordersCollection.aggregate([
                {
                    $match: {
                        paymentStatus: "paid",
                    },
                },
                {
                    $unwind: "$items",
                },
                {
                    $addFields: {
                        productObjectId: {
                            $convert: {
                                input: "$items.productId",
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
                        "product.sellerId": userId,
                    },
                },
                {
                    $group: {
                        _id: null,
                        totalSales: {
                            $sum: {
                                $ifNull: ["$items.quantity", 1],
                            },
                        },
                        grossEarnings: {
                            $sum: {
                                $multiply: [
                                    "$items.price",
                                    {
                                        $ifNull: [
                                            "$items.quantity",
                                            1,
                                        ],
                                    },
                                ],
                            },
                        },
                    },
                },
            ]).toArray(),
        ]);

        const averageRating =
            ratingResult[0]?.averageRating || 0;

        const totalSales =
            salesResult[0]?.totalSales || 0;

        const grossEarnings =
            salesResult[0]?.grossEarnings || 0;

        // Seller receives 90% after the 10% platform commission
        const totalEarnings = grossEarnings * 0.9;

        return res.status(200).json({
            success: true,
            data: {
                totalProducts,
                publishedProducts,
                pendingProducts,
                totalSales,
                totalEarnings: Number(totalEarnings.toFixed(2)),
                averageRating: Number(averageRating.toFixed(1)),
            },
        });

    } catch (error) {
        console.error("Seller overview error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch seller dashboard overview.",
        });
    }
});

// Get the logged-in seller's products
router.get("/my-products", authMiddleware, async (req, res) => {
    try {
        const { usersCollection, productsCollection } = getCollections();

        const userId = String(req.user.id);

        if (!ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        const user = await usersCollection.findOne({
            _id: new ObjectId(userId),
        });

        if (!user || user.role !== "seller") {
            return res.status(403).json({
                success: false,
                message: "Seller access required.",
            });
        }

        const {
            search,
            status,
            page = 1,
            limit = 10,
        } = req.query;

        const currentPage = Math.max(1, Number(page) || 1);
        const pageSize = Math.min(50, Math.max(1, Number(limit) || 10));
        const skip = (currentPage - 1) * pageSize;

        const filter = {
            sellerId: userId,
        };

        if (search) {
            const keyword = String(search).trim();

            if (keyword) {
                filter.name = {
                    $regex: keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                    $options: "i",
                };
            }
        }

        const allowedStatuses = ["approved", "pending", "rejected"];

        if (status && allowedStatuses.includes(String(status))) {
            filter.status = String(status);
        }

        const [products, totalProducts] = await Promise.all([
            productsCollection
                .find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(pageSize)
                .toArray(),

            productsCollection.countDocuments(filter),
        ]);

        return res.status(200).json({
            success: true,
            data: products,
            pagination: {
                totalProducts,
                currentPage,
                totalPages: Math.ceil(totalProducts / pageSize),
                pageSize,
            },
        });

    } catch (error) {
        console.error("Fetch seller products error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch your products.",
        });
    }
});

// Create a new digital product
router.post("/my-products", authMiddleware, async (req, res) => {
    try {
        const { usersCollection, productsCollection } = getCollections();

        const userId = String(req.user.id);

        if (!ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        const user = await usersCollection.findOne({
            _id: new ObjectId(userId),
        });

        if (!user || user.role !== "seller") {
            return res.status(403).json({
                success: false,
                message: "Seller access required.",
            });
        }

        const {
            name,
            category,
            shortDescription,
            description,
            thumbnail,
            price,
            fileType,
            fileSize,
            tags,
            previewImages,
        } = req.body;

        if (
            !name?.trim() ||
            !category?.trim() ||
            !shortDescription?.trim() ||
            !description?.trim() ||
            !thumbnail?.trim() ||
            price === undefined ||
            !fileType?.trim() ||
            !fileSize?.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide all required product information.",
            });
        }

        const productPrice = Number(price);

        if (!Number.isFinite(productPrice) || productPrice < 0) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid product price.",
            });
        }

        let thumbnailUrl;

        try {
            thumbnailUrl = new URL(thumbnail.trim());

            if (!["http:", "https:"].includes(thumbnailUrl.protocol)) {
                throw new Error("Invalid URL");
            }
        } catch {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid thumbnail URL.",
            });
        }

        const productId = new ObjectId();

        const slug = name.trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");

        const product = {
            _id: productId,
            name: name.trim(),
            slug: `${slug}-${productId.toString().slice(-6)}`,
            category: category.trim(),
            shortDescription: shortDescription.trim(),
            description: description.trim(),
            thumbnail: thumbnailUrl.toString(),
            previewImages: Array.isArray(previewImages)
                ? previewImages
                : [],
            price: productPrice,
            fileType: fileType.trim(),
            fileSize: fileSize.trim(),
            tags: Array.isArray(tags)
                ? tags.map(tag => String(tag).trim()).filter(Boolean)
                : [],
            averageRating: 0,
            totalReviews: 0,
            totalSales: 0,
            sellerId: userId,
            sellerName: user.name || "",
            sellerImage: user.image || "",
            status: "pending",
            isDemo: false,
            createdAt: new Date(),
            updatedAt: new Date(),
        };

        await productsCollection.insertOne(product);

        return res.status(201).json({
            success: true,
            message: "Product submitted for admin approval.",
            data: product,
        });

    } catch (error) {
        console.error("Create seller product error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to create product.",
        });
    }
});

// Get the logged-in user's seller application
router.get("/my-application", authMiddleware, async (req, res) => {
    try {
        const { usersCollection } = getCollections();
        const userId = String(req.user.id);

        if (!ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        const user = await usersCollection.findOne({
            _id: new ObjectId(userId),
        });

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        return res.status(200).json({
            success: true,
            data: user.sellerApplication || null,
        });
    } catch (error) {
        console.error("Get seller application error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch seller application.",
        });
    }
});

// Submit a seller application
router.post("/apply", authMiddleware, async (req, res) => {
    try {
        const { usersCollection } = getCollections();
        const userId = String(req.user.id);

        if (!ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        const storeName = req.body.storeName?.trim();
        const storeDescription = req.body.storeDescription?.trim();

        if (!storeName || !storeDescription) {
            return res.status(400).json({
                success: false,
                message: "Store name and description are required.",
            });
        }

        if (storeName.length < 3 || storeName.length > 60) {
            return res.status(400).json({
                success: false,
                message: "Store name must be between 3 and 60 characters.",
            });
        }

        if (
            storeDescription.length < 20 ||
            storeDescription.length > 1000
        ) {
            return res.status(400).json({
                success: false,
                message: "Store description must be between 20 and 1000 characters.",
            });
        }

        const userObjectId = new ObjectId(userId);

        const user = await usersCollection.findOne({
            _id: userObjectId,
        });

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        if (user.role !== "buyer") {
            return res.status(403).json({
                success: false,
                message: "Only Buyers can apply to become Sellers.",
            });
        }

        if (user.sellerApplication?.status === "pending") {
            return res.status(409).json({
                success: false,
                message: "Your application is already under review.",
            });
        }

        if (user.sellerApplication?.status === "approved") {
            return res.status(409).json({
                success: false,
                message: "Your application has already been approved.",
            });
        }

        const application = {
            storeName,
            storeDescription,
            status: "pending",
            rejectionReason: "",
            submittedAt: new Date(),
            updatedAt: new Date(),
        };

        await usersCollection.updateOne(
            { _id: userObjectId },
            {
                $set: {
                    sellerApplication: application,
                },
            }
        );

        return res.status(201).json({
            success: true,
            message: "Seller application submitted successfully.",
            data: application,
        });
    } catch (error) {
        console.error("Submit seller application error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to submit seller application.",
        });
    }
});

export default router;