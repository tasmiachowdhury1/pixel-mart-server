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

// Delete a seller's product
router.delete("/my-products/:productId", authMiddleware, async (req, res) => {
    try {
        const {
            usersCollection,
            productsCollection,
            ordersCollection,
            reviewsCollection,
        } = getCollections();

        const userId = String(req.user.id);
        const { productId } = req.params;

        if (!ObjectId.isValid(userId) || !ObjectId.isValid(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user or product ID.",
            });
        }

        // Verify seller role
        const user = await usersCollection.findOne({
            _id: new ObjectId(userId),
        });

        if (!user || user.role !== "seller") {
            return res.status(403).json({
                success: false,
                message: "Seller access required.",
            });
        }

        // Find the product and verify ownership
        const productObjectId = new ObjectId(productId);

        const product = await productsCollection.findOne({
            _id: productObjectId,
            sellerId: userId,
        });

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found or you don't own this product.",
            });
        }

        // Prevent deleting products referenced by orders
        const existingOrder = await ordersCollection.findOne({
            "items.productId": {
                $in: [productObjectId, productId],
            },
        });

        if (existingOrder) {
            return res.status(409).json({
                success: false,
                message: "This product cannot be deleted because it has order records.",
            });
        }

        // Prevent deleting products with reviews
        const existingReview = await reviewsCollection.findOne({
            productId: {
                $in: [productObjectId, productId],
            },
        });

        if (existingReview) {
            return res.status(409).json({
                success: false,
                message: "This product cannot be deleted because it has reviews.",
            });
        }

        await productsCollection.deleteOne({
            _id: productObjectId,
            sellerId: userId,
        });

        return res.status(200).json({
            success: true,
            message: "Product deleted successfully.",
        });

    } catch (error) {
        console.error("Delete seller product error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to delete product.",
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

// Get the logged-in seller's orders
router.get("/my-orders", authMiddleware, async (req, res) => {
    try {
        const {
            usersCollection,
            ordersCollection,
        } = getCollections();

        const userId = String(req.user.id);

        if (!ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        // Verify seller role from database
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
            page = 1,
            limit = 10,
        } = req.query;

        const currentPage = Math.max(1, Number(page) || 1);
        const pageSize = Math.min(50, Math.max(1, Number(limit) || 10));
        const skip = (currentPage - 1) * pageSize;

        const result = await ordersCollection.aggregate([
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
                    _id: "$_id",
                    buyerName: {
                        $first: "$buyerName",
                    },
                    buyerEmail: {
                        $first: "$buyerEmail",
                    },
                    paymentStatus: {
                        $first: "$paymentStatus",
                    },
                    orderStatus: {
                        $first: "$orderStatus",
                    },
                    createdAt: {
                        $first: "$createdAt",
                    },
                    items: {
                        $push: {
                            productId: "$items.productId",
                            name: "$items.name",
                            thumbnail: "$items.thumbnail",
                            category: "$items.category",
                            price: "$items.price",
                            quantity: {
                                $ifNull: ["$items.quantity", 1],
                            },
                            fileType: "$items.fileType",
                            fileSize: "$items.fileSize",
                        },
                    },
                    sellerGross: {
                        $sum: {
                            $multiply: [
                                "$items.price",
                                {
                                    $ifNull: ["$items.quantity", 1],
                                },
                            ],
                        },
                    },
                    totalItems: {
                        $sum: {
                            $ifNull: ["$items.quantity", 1],
                        },
                    },
                },
            },
            {
                $addFields: {
                    sellerEarnings: {
                        $multiply: ["$sellerGross", 0.9],
                    },
                },
            },
            {
                $sort: {
                    createdAt: -1,
                },
            },
            {
                $facet: {
                    orders: [
                        { $skip: skip },
                        { $limit: pageSize },
                    ],
                    summary: [
                        {
                            $group: {
                                _id: null,
                                totalOrders: {
                                    $sum: 1,
                                },
                                totalSales: {
                                    $sum: "$totalItems",
                                },
                                grossEarnings: {
                                    $sum: "$sellerGross",
                                },
                                totalEarnings: {
                                    $sum: "$sellerEarnings",
                                },
                            },
                        },
                    ],
                },
            },
        ]).toArray();

        const orders = result[0]?.orders || [];
        const summary = result[0]?.summary[0] || {
            totalOrders: 0,
            totalSales: 0,
            grossEarnings: 0,
            totalEarnings: 0,
        };

        return res.status(200).json({
            success: true,
            data: orders,
            summary: {
                totalOrders: summary.totalOrders,
                totalSales: summary.totalSales,
                grossEarnings: Number(summary.grossEarnings.toFixed(2)),
                totalEarnings: Number(summary.totalEarnings.toFixed(2)),
            },
            pagination: {
                currentPage,
                totalPages: Math.ceil(
                    summary.totalOrders / pageSize
                ),
                totalOrders: summary.totalOrders,
                pageSize,
            },
        });

    } catch (error) {
        console.error("Fetch seller orders error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch seller orders.",
        });
    }
});

// Get the logged-in seller's profile
router.get("/profile", authMiddleware, async (req, res) => {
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

        if (!user || user.role !== "seller") {
            return res.status(403).json({
                success: false,
                message: "Seller access required.",
            });
        }

        return res.status(200).json({
            success: true,
            data: {
                name: user.name || "",
                email: user.email || "",
                image: user.image || "",
                role: user.role,
                storeName: user.sellerApplication?.storeName || "",
                storeDescription:
                    user.sellerApplication?.storeDescription || "",
            },
        });
    } catch (error) {
        console.error("Fetch seller profile error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch seller profile.",
        });
    }
});


// Update the logged-in seller's profile
router.patch("/profile", authMiddleware, async (req, res) => {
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

        if (!user || user.role !== "seller") {
            return res.status(403).json({
                success: false,
                message: "Seller access required.",
            });
        }

        const {
            name,
            image,
            storeName,
            storeDescription,
        } = req.body;

        if (
            typeof name !== "string" ||
            name.trim().length < 2 ||
            name.trim().length > 60
        ) {
            return res.status(400).json({
                success: false,
                message: "Name must be between 2 and 60 characters.",
            });
        }

        if (
            typeof image !== "string" ||
            !image.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "A profile image URL is required.",
            });
        }

        try {
            const imageUrl = new URL(image.trim());

            if (!["http:", "https:"].includes(imageUrl.protocol)) {
                throw new Error("Invalid URL");
            }
        } catch {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid profile image URL.",
            });
        }

        if (
            typeof storeName !== "string" ||
            storeName.trim().length < 3 ||
            storeName.trim().length > 60
        ) {
            return res.status(400).json({
                success: false,
                message: "Store name must be between 3 and 60 characters.",
            });
        }

        if (
            typeof storeDescription !== "string" ||
            storeDescription.trim().length < 20 ||
            storeDescription.trim().length > 1000
        ) {
            return res.status(400).json({
                success: false,
                message: "Store description must be between 20 and 1000 characters.",
            });
        }

        const updatedAt = new Date();

        await usersCollection.updateOne(
            {
                _id: new ObjectId(userId),
            },
            {
                $set: {
                    name: name.trim(),
                    image: image.trim(),
                    "sellerApplication.storeName": storeName.trim(),
                    "sellerApplication.storeDescription":
                        storeDescription.trim(),
                    "sellerApplication.updatedAt": updatedAt,
                },
            }
        );

        const updatedUser = await usersCollection.findOne({
            _id: new ObjectId(userId),
        });

        return res.status(200).json({
            success: true,
            message: "Seller profile updated successfully.",
            data: {
                name: updatedUser.name || "",
                email: updatedUser.email || "",
                image: updatedUser.image || "",
                role: updatedUser.role,
                storeName:
                    updatedUser.sellerApplication?.storeName || "",
                storeDescription:
                    updatedUser.sellerApplication?.storeDescription || "",
            },
        });
    } catch (error) {
        console.error("Update seller profile error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update seller profile.",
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