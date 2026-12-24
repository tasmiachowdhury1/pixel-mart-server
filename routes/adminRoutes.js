import express from "express";
import { ObjectId } from "mongodb";
import { getCollections } from "../collections.js";
import { verifyAdmin } from "../middleware/authMiddleware.js";
import { last12MonthKeys } from "../utils/months.js";

const router = express.Router();

// All routes below require authentication and admin permission
router.use(verifyAdmin);

/* -------------------------------------------------------------------------- */
/*                            ADMIN DASHBOARD                                 */
/* -------------------------------------------------------------------------- */

// GET: Admin dashboard overview
router.get("/overview", async (req, res) => {
    try {
        const {
            usersCollection,
            productsCollection,
            ordersCollection,
        } = getCollections();

        const [
            totalUsers,
            totalBuyers,
            totalSellers,
            pendingApplications,
            totalProducts,
            totalOrders,
            paidOrders,
        ] = await Promise.all([
            usersCollection.countDocuments(),
            usersCollection.countDocuments({ role: "buyer" }),
            usersCollection.countDocuments({ role: "seller" }),
            usersCollection.countDocuments({
                "sellerApplication.status": "pending",
            }),
            productsCollection.countDocuments(),
            ordersCollection.countDocuments(),
            ordersCollection.countDocuments({ paymentStatus: "paid" }),
        ]);

        return res.status(200).json({
            success: true,
            data: {
                totalUsers,
                totalBuyers,
                totalSellers,
                pendingApplications,
                totalProducts,
                totalOrders,
                paidOrders,
            },
        });
    } catch (error) {
        console.error("Admin overview error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch admin dashboard overview.",
        });
    }
});

// GET: Check order payment statuses
router.get("/order-status-summary", async (req, res) => {
    try {
        const { ordersCollection } = getCollections();

        const summary = await ordersCollection.aggregate([
            {
                $group: {
                    _id: "$paymentStatus",
                    count: { $sum: 1 },
                },
            },
        ]).toArray();

        return res.status(200).json({
            success: true,
            data: summary,
        });
    } catch (error) {
        console.error("Order status summary error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch order status summary.",
        });
    }
});

/* -------------------------------------------------------------------------- */
/*                            USER MANAGEMENT                                 */
/* -------------------------------------------------------------------------- */

// GET: Fetch users with search, role filter, and pagination
router.get("/users", async (req, res) => {
    try {
        const { usersCollection } = getCollections();

        const search = String(req.query.search || "").trim();
        const role = String(req.query.role || "all").trim().toLowerCase();

        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(
            50,
            Math.max(1, parseInt(req.query.limit, 10) || 10)
        );

        const filter = {};

        if (["admin", "seller", "buyer"].includes(role)) {
            filter.role = role;
        } else if (role !== "all") {
            return res.status(400).json({
                success: false,
                message: "Invalid user role filter.",
            });
        }

        if (search) {
            const escapedSearch = search.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            const searchRegex = new RegExp(escapedSearch, "i");

            filter.$or = [
                { name: searchRegex },
                { email: searchRegex },
            ];
        }

        const skip = (page - 1) * limit;

        const [users, totalUsers] = await Promise.all([
            usersCollection
                .find(filter, {
                    projection: {
                        name: 1,
                        email: 1,
                        image: 1,
                        role: 1,
                        accountStatus: 1,
                        createdAt: 1,
                        emailVerified: 1,
                        sellerApplication: 1,
                    },
                })
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .toArray(),

            usersCollection.countDocuments(filter),
        ]);

        return res.status(200).json({
            success: true,
            data: users,
            pagination: {
                totalUsers,
                currentPage: page,
                totalPages: Math.ceil(totalUsers / limit),
                pageSize: limit,
            },
        });
    } catch (error) {
        console.error("Fetch admin users error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch users.",
        });
    }
});

// PATCH: Change a user's role
router.patch("/users/:userId/role", async (req, res) => {
    try {
        const { usersCollection } = getCollections();
        const { userId } = req.params;
        const { role } = req.body;

        const adminId = String(req.user.id);

        if (!ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        if (!["buyer", "seller"].includes(role)) {
            return res.status(400).json({
                success: false,
                message: "Only Buyer and Seller roles can be assigned here.",
            });
        }

        if (userId === adminId) {
            return res.status(403).json({
                success: false,
                message: "You cannot change your own admin role.",
            });
        }

        const targetUser = await usersCollection.findOne({
            _id: new ObjectId(userId),
        });

        if (!targetUser) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        if (targetUser.role === "admin") {
            return res.status(403).json({
                success: false,
                message: "Admin accounts cannot be modified through user management.",
            });
        }

        // A seller role can only be assigned through seller application approval.
        if (
            role === "seller" &&
            targetUser.role !== "seller"
        ) {
            return res.status(403).json({
                success: false,
                message: "Users must have an approved seller application before becoming sellers.",
            });
        }

        if (
            targetUser.role === "seller" &&
            role === "buyer"
        ) {
            return res.status(403).json({
                success: false,
                message: "Seller accounts cannot be demoted through user management.",
            });
        }

        const result = await usersCollection.updateOne(
            {
                _id: new ObjectId(userId),
                role: "buyer",
            },
            {
                $set: {
                    role,
                    updatedAt: new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(409).json({
                success: false,
                message: "User role could not be updated.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "User role updated successfully.",
        });
    } catch (error) {
        console.error("Update user role error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update user role.",
        });
    }
});

/* -------------------------------------------------------------------------- */
/*                          ACCOUNT STATUS (BLOCK)                             */
/* -------------------------------------------------------------------------- */

// PATCH: Block a user — the account loses access to every authenticated
// action (purchasing, selling, uploads, dashboard) until unblocked.
router.patch("/users/:userId/block", async (req, res) => {
    try {
        const { usersCollection } = getCollections();
        const { userId } = req.params;

        const adminId = String(req.user.id);

        if (!ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        if (userId === adminId) {
            return res.status(403).json({
                success: false,
                message: "You cannot block your own admin account.",
            });
        }

        const targetUser = await usersCollection.findOne({
            _id: new ObjectId(userId),
        });

        if (!targetUser) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        // Admin accounts are never blockable, which also protects the
        // only active admin from being locked out of the platform.
        if (targetUser.role === "admin") {
            return res.status(403).json({
                success: false,
                message: "Admin accounts cannot be blocked.",
            });
        }

        const result = await usersCollection.updateOne(
            { _id: new ObjectId(userId) },
            {
                $set: {
                    accountStatus: "blocked",
                    updatedAt: new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "User blocked successfully.",
        });
    } catch (error) {
        console.error("Block user error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to block the user.",
        });
    }
});

// PATCH: Unblock a previously blocked user
router.patch("/users/:userId/unblock", async (req, res) => {
    try {
        const { usersCollection } = getCollections();
        const { userId } = req.params;

        if (!ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        const targetUser = await usersCollection.findOne({
            _id: new ObjectId(userId),
        });

        if (!targetUser) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        const result = await usersCollection.updateOne(
            { _id: new ObjectId(userId) },
            {
                $set: {
                    accountStatus: "active",
                    updatedAt: new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "User unblocked successfully.",
        });
    } catch (error) {
        console.error("Unblock user error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to unblock the user.",
        });
    }
});

/* -------------------------------------------------------------------------- */
/*                          SELLER APPLICATIONS                               */
/* -------------------------------------------------------------------------- */

// GET: Fetch all pending seller applications
router.get("/seller-applications", async (req, res) => {
    try {
        const { usersCollection } = getCollections();

        const applications = await usersCollection
            .find(
                { "sellerApplication.status": "pending" },
                {
                    projection: {
                        name: 1,
                        email: 1,
                        image: 1,
                        sellerApplication: 1,
                    },
                }
            )
            .sort({ "sellerApplication.submittedAt": -1 })
            .toArray();

        return res.status(200).json({
            success: true,
            count: applications.length,
            data: applications,
        });
    } catch (error) {
        console.error("Fetch seller applications error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch seller applications.",
        });
    }
});

// PATCH: Approve a seller application
router.patch("/seller-applications/:userId/approve", async (req, res) => {
    try {
        const { usersCollection } = getCollections();
        const { userId } = req.params;

        if (!ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        const result = await usersCollection.updateOne(
            {
                _id: new ObjectId(userId),
                role: "buyer",
                "sellerApplication.status": "pending",
            },
            {
                $set: {
                    role: "seller",
                    "sellerApplication.status": "approved",
                    "sellerApplication.updatedAt": new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "Pending seller application not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Seller application approved successfully.",
        });
    } catch (error) {
        console.error("Approve seller application error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to approve seller application.",
        });
    }
});

// PATCH: Reject a seller application
router.patch("/seller-applications/:userId/reject", async (req, res) => {
    try {
        const { usersCollection } = getCollections();
        const { userId } = req.params;
        const rejectionReason = req.body.rejectionReason?.trim();

        if (!ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        if (
            !rejectionReason ||
            rejectionReason.length < 5 ||
            rejectionReason.length > 500
        ) {
            return res.status(400).json({
                success: false,
                message: "Rejection reason must be between 5 and 500 characters.",
            });
        }

        const result = await usersCollection.updateOne(
            {
                _id: new ObjectId(userId),
                role: "buyer",
                "sellerApplication.status": "pending",
            },
            {
                $set: {
                    "sellerApplication.status": "rejected",
                    "sellerApplication.rejectionReason": rejectionReason,
                    "sellerApplication.updatedAt": new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "Pending seller application not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Seller application rejected successfully.",
        });
    } catch (error) {
        console.error("Reject seller application error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to reject seller application.",
        });
    }
});

/* -------------------------------------------------------------------------- */
/*                            PRODUCT MANAGEMENT                               */
/* -------------------------------------------------------------------------- */

// GET: Fetch and filter marketplace products
router.get("/products", async (req, res) => {
    try {
        const { productsCollection } = getCollections();

        const search = String(req.query.search || "").trim();
        const status = String(req.query.status || "all").trim().toLowerCase();

        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(
            50,
            Math.max(1, parseInt(req.query.limit, 10) || 10)
        );

        const filter = {};

        if (["pending", "approved", "rejected"].includes(status)) {
            filter.status = status;
        } else if (status !== "all") {
            return res.status(400).json({
                success: false,
                message: "Invalid product status filter.",
            });
        }

        if (search) {
            const escapedSearch = search.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            const searchRegex = new RegExp(escapedSearch, "i");

            filter.$or = [
                { name: searchRegex },
                { description: searchRegex },
                { category: searchRegex },
            ];
        }

        const skip = (page - 1) * limit;

        const [products, totalProducts] = await Promise.all([
            productsCollection
                .find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .toArray(),

            productsCollection.countDocuments(filter),
        ]);

        return res.status(200).json({
            success: true,
            data: products,
            pagination: {
                totalProducts,
                currentPage: page,
                totalPages: Math.ceil(totalProducts / limit),
                pageSize: limit,
            },
        });
    } catch (error) {
        console.error("Fetch admin products error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch marketplace products.",
        });
    }
});

// PATCH: Approve a pending product
router.patch("/products/:productId/approve", async (req, res) => {
    try {
        const { productsCollection } = getCollections();
        const { productId } = req.params;

        if (!ObjectId.isValid(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID.",
            });
        }

        const result = await productsCollection.updateOne(
            {
                _id: new ObjectId(productId),
                status: "pending",
            },
            {
                $set: {
                    status: "approved",
                    approvedAt: new Date(),
                    updatedAt: new Date(),
                },
                $unset: {
                    rejectionReason: "",
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "Pending product not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Product approved successfully.",
        });
    } catch (error) {
        console.error("Approve product error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to approve product.",
        });
    }
});

// PATCH: Reject a pending product
router.patch("/products/:productId/reject", async (req, res) => {
    try {
        const { productsCollection } = getCollections();
        const { productId } = req.params;
        const rejectionReason = req.body.rejectionReason?.trim();

        if (!ObjectId.isValid(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID.",
            });
        }

        if (
            !rejectionReason ||
            rejectionReason.length < 5 ||
            rejectionReason.length > 500
        ) {
            return res.status(400).json({
                success: false,
                message: "Rejection reason must be between 5 and 500 characters.",
            });
        }

        const result = await productsCollection.updateOne(
            {
                _id: new ObjectId(productId),
                status: "pending",
            },
            {
                $set: {
                    status: "rejected",
                    rejectionReason,
                    rejectedAt: new Date(),
                    updatedAt: new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "Pending product not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Product rejected successfully.",
        });
    } catch (error) {
        console.error("Reject product error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to reject product.",
        });
    }
});

/* -------------------------------------------------------------------------- */
/*                          ORDER MANAGEMENT                                  */
/* -------------------------------------------------------------------------- */

// GET: Fetch all orders (any status) with buyer info, search, status
// filter, and pagination
router.get("/orders", async (req, res) => {
    try {
        const { ordersCollection } = getCollections();

        const search = String(req.query.search || "").trim();
        const status = String(req.query.status || "all").trim().toLowerCase();

        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(
            50,
            Math.max(1, parseInt(req.query.limit, 10) || 10)
        );

        // Real values of paymentStatus / orderStatus on order documents.
        const allowedStatuses = [
            "pending",
            "paid",
            "failed",
            "expired",
            "completed",
            "cancelled",
        ];

        const andConditions = [];

        if (allowedStatuses.includes(status)) {
            // "pending" exists on both fields, the other values only on one.
            // Matching either keeps the filter honest regardless of where the
            // checkout flow recorded the status.
            andConditions.push({
                $or: [
                    { paymentStatus: status },
                    { orderStatus: status },
                ],
            });
        } else if (status !== "all") {
            return res.status(400).json({
                success: false,
                message: "Invalid order status filter.",
            });
        }

        if (search) {
            const escapedSearch = search.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            const searchRegex = new RegExp(escapedSearch, "i");

            andConditions.push({
                $or: [
                    // Order id (matched as a case-insensitive substring)
                    {
                        $expr: {
                            $ne: [
                                {
                                    $indexOfCP: [
                                        {
                                            $toLower: {
                                                $toString: "$_id",
                                            },
                                        },
                                        search.toLowerCase(),
                                    ],
                                },
                                -1,
                            ],
                        },
                    },
                    // Transaction ids
                    { stripeSessionId: searchRegex },
                    { stripePaymentIntentId: searchRegex },
                    // Buyer email
                    { buyerEmail: searchRegex },
                ],
            });
        }

        const matchStage = andConditions.length
            ? { $and: andConditions }
            : {};

        const skip = (page - 1) * limit;

        const pipeline = [
            { $match: matchStage },

            // Join the buyer's account by id (string -> ObjectId) or email,
            // projecting only name/email — never password or session fields.
            {
                $lookup: {
                    from: "user",
                    let: {
                        buyerObjectId: {
                            $convert: {
                                input: "$buyerId",
                                to: "objectId",
                                onError: null,
                                onNull: null,
                            },
                        },
                        email: "$buyerEmail",
                    },
                    pipeline: [
                        {
                            $match: {
                                $expr: {
                                    $or: [
                                        {
                                            $eq: [
                                                "$_id",
                                                "$$buyerObjectId",
                                            ],
                                        },
                                        {
                                            $eq: [
                                                "$email",
                                                "$$email",
                                            ],
                                        },
                                    ],
                                },
                            },
                        },
                        {
                            $project: {
                                name: 1,
                                email: 1,
                            },
                        },
                    ],
                    as: "buyerUser",
                },
            },

            // Flatten the lookup result so missing fields fall back to the
            // order's embedded buyerName/buyerEmail correctly ($ifNull on a
            // field path through an array yields [] instead of "missing").
            {
                $addFields: {
                    buyerUserDoc: {
                        $arrayElemAt: ["$buyerUser", 0],
                    },
                },
            },

            { $sort: { createdAt: -1 } },

            {
                $facet: {
                    orders: [
                        { $skip: skip },
                        { $limit: limit },
                        {
                            $project: {
                                _id: 0,
                                orderId: { $toString: "$_id" },
                                date: "$createdAt",
                                buyer: {
                                    name: {
                                        $ifNull: [
                                            "$buyerUserDoc.name",
                                            "$buyerName",
                                        ],
                                    },
                                    email: {
                                        $ifNull: [
                                            "$buyerUserDoc.email",
                                            "$buyerEmail",
                                        ],
                                    },
                                },
                                items: {
                                    $map: {
                                        input: {
                                            $ifNull: ["$items", []],
                                        },
                                        as: "item",
                                        in: {
                                            productId:
                                                "$$item.productId",
                                            name: "$$item.name",
                                            quantity: {
                                                $ifNull: [
                                                    "$$item.quantity",
                                                    1,
                                                ],
                                            },
                                            price: "$$item.price",
                                        },
                                    },
                                },
                                totalAmount: 1,
                                currency: 1,
                                paymentStatus: 1,
                                orderStatus: 1,
                            },
                        },
                    ],
                    total: [{ $count: "count" }],
                },
            },
        ];

        const [result] = await ordersCollection
            .aggregate(pipeline)
            .toArray();

        const orders = result?.orders || [];
        const total = result?.total[0]?.count || 0;

        return res.status(200).json({
            success: true,
            orders,
            total,
            page,
            totalPages: Math.ceil(total / limit),
            pageSize: limit,
        });
    } catch (error) {
        console.error("Fetch admin orders error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch orders.",
        });
    }
});

/* -------------------------------------------------------------------------- */
/*                          PAYMENT MANAGEMENT                                */
/* -------------------------------------------------------------------------- */

// GET: Fetch payment records with buyer info, search, status filter,
// and pagination
//
router.get("/payments", async (req, res) => {
    try {
        const { paymentsCollection } = getCollections();

        const search = String(req.query.search || "").trim();
        const status = String(req.query.status || "all").trim().toLowerCase();

        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(
            50,
            Math.max(1, parseInt(req.query.limit, 10) || 10)
        );

        // Real paymentStatus values written to the payments collection.
        const allowedStatuses = [
            "pending",
            "paid",
            "failed",
            "expired",
        ];

        const matchStage = {};

        if (allowedStatuses.includes(status)) {
            matchStage.paymentStatus = status;
        } else if (status !== "all") {
            return res.status(400).json({
                success: false,
                message: "Invalid payment status filter.",
            });
        }

        if (search) {
            const escapedSearch = search.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            const searchRegex = new RegExp(escapedSearch, "i");

            matchStage.$or = [
                // Transaction ids
                { stripePaymentIntentId: searchRegex },
                { stripeSessionId: searchRegex },
                // Order id (matched as a case-insensitive substring)
                {
                    $expr: {
                        $ne: [
                            {
                                $indexOfCP: [
                                    {
                                        $toLower: {
                                            $toString: "$orderId",
                                        },
                                    },
                                    search.toLowerCase(),
                                ],
                            },
                            -1,
                        ],
                    },
                },
            ];
        }

        const skip = (page - 1) * limit;

        const pipeline = [
            { $match: matchStage },

            // Join the buyer's account by id or email (name/email only)
            {
                $lookup: {
                    from: "user",
                    let: {
                        buyerObjectId: {
                            $convert: {
                                input: "$buyerId",
                                to: "objectId",
                                onError: null,
                                onNull: null,
                            },
                        },
                        email: "$buyerEmail",
                    },
                    pipeline: [
                        {
                            $match: {
                                $expr: {
                                    $or: [
                                        {
                                            $eq: [
                                                "$_id",
                                                "$$buyerObjectId",
                                            ],
                                        },
                                        {
                                            $eq: [
                                                "$email",
                                                "$$email",
                                            ],
                                        },
                                    ],
                                },
                            },
                        },
                        {
                            $project: {
                                name: 1,
                                email: 1,
                            },
                        },
                    ],
                    as: "buyerUser",
                },
            },

            // Fallback buyer name lives on the order document
            {
                $lookup: {
                    from: "orders",
                    localField: "orderId",
                    foreignField: "_id",
                    as: "order",
                },
            },

            // Flatten both lookups so $ifNull sees real missing fields
            // (field paths through arrays resolve to [] instead).
            {
                $addFields: {
                    buyerUserDoc: {
                        $arrayElemAt: ["$buyerUser", 0],
                    },
                    orderDoc: {
                        $arrayElemAt: ["$order", 0],
                    },
                },
            },

            { $sort: { createdAt: -1 } },

            {
                $facet: {
                    payments: [
                        { $skip: skip },
                        { $limit: limit },
                        {
                            $project: {
                                _id: 0,
                                // Payment intent is the canonical transaction
                                // id; the session id covers pre-payment rows.
                                transactionId: {
                                    $ifNull: [
                                        "$stripePaymentIntentId",
                                        "$stripeSessionId",
                                    ],
                                },
                                stripeSessionId: 1,
                                orderId: { $toString: "$orderId" },
                                buyer: {
                                    name: {
                                        $ifNull: [
                                            "$buyerUserDoc.name",
                                            {
                                                $ifNull: [
                                                    "$orderDoc.buyerName",
                                                    "",
                                                ],
                                            },
                                        ],
                                    },
                                    email: {
                                        $ifNull: [
                                            "$buyerUserDoc.email",
                                            "$buyerEmail",
                                        ],
                                    },
                                },
                                gateway: { $literal: "stripe" },
                                amount: 1,
                                currency: 1,
                                paymentStatus: 1,
                                // Prefer the validation date, fall back to
                                // when the payment record was created.
                                date: {
                                    $ifNull: ["$paidAt", "$createdAt"],
                                },
                            },
                        },
                    ],
                    total: [{ $count: "count" }],
                },
            },
        ];

        const [result] = await paymentsCollection
            .aggregate(pipeline)
            .toArray();

        const payments = result?.payments || [];
        const total = result?.total[0]?.count || 0;

        return res.status(200).json({
            success: true,
            payments,
            total,
            page,
            totalPages: Math.ceil(total / limit),
            pageSize: limit,
        });
    } catch (error) {
        console.error("Fetch admin payments error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch payments.",
        });
    }
});

/* -------------------------------------------------------------------------- */
/*                          REVIEW MANAGEMENT                                 */
/* -------------------------------------------------------------------------- */

// GET: Fetch all reviews with reviewer and product names
router.get("/reviews", async (req, res) => {
    try {
        const { reviewsCollection } = getCollections();

        const ratingRaw = String(req.query.rating || "").trim();

        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(
            50,
            Math.max(1, parseInt(req.query.limit, 10) || 10)
        );

        const matchStage = {};

        if (ratingRaw && ratingRaw !== "all") {
            const rating = Number(ratingRaw);

            if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid rating filter.",
                });
            }

            matchStage.rating = rating;
        }

        const skip = (page - 1) * limit;

        const pipeline = [
            { $match: matchStage },

            // productId is stored as an ObjectId by the API but may be a
            // string in older documents — same conversion used elsewhere.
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
                    buyerObjectId: {
                        $convert: {
                            input: "$buyerId",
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
                $lookup: {
                    from: "user",
                    localField: "buyerObjectId",
                    foreignField: "_id",
                    as: "reviewerUser",
                },
            },

            // Flatten the reviewer lookup so $ifNull sees real missing
            // fields (field paths through arrays resolve to [] instead).
            {
                $addFields: {
                    reviewerUserDoc: {
                        $arrayElemAt: ["$reviewerUser", 0],
                    },
                },
            },

            { $sort: { createdAt: -1 } },

            {
                $facet: {
                    reviews: [
                        { $skip: skip },
                        { $limit: limit },
                        {
                            $project: {
                                _id: 0,
                                reviewId: { $toString: "$_id" },
                                productId: {
                                    $toString: {
                                        $ifNull: ["$productId", ""],
                                    },
                                },
                                productName: {
                                    $ifNull: [
                                        {
                                            $arrayElemAt: [
                                                "$product.name",
                                                0,
                                            ],
                                        },
                                        "Unknown product",
                                    ],
                                },
                                productImage: {
                                    $arrayElemAt: [
                                        "$product.thumbnail",
                                        0,
                                    ],
                                },
                                // Seeded reviews only carry reviewerName;
                                // account-backed reviews resolve the name
                                // and email from the buyer's user document.
                                reviewer: {
                                    name: {
                                        $ifNull: [
                                            "$reviewerUserDoc.name",
                                            "$reviewerName",
                                        ],
                                    },
                                    email: {
                                        $ifNull: [
                                            "$reviewerUserDoc.email",
                                            null,
                                        ],
                                    },
                                },
                                rating: 1,
                                comment: 1,
                                createdAt: 1,
                                updatedAt: 1,
                            },
                        },
                    ],
                    total: [{ $count: "count" }],
                },
            },
        ];

        const [result] = await reviewsCollection
            .aggregate(pipeline)
            .toArray();

        const reviews = result?.reviews || [];
        const total = result?.total[0]?.count || 0;

        return res.status(200).json({
            success: true,
            reviews,
            total,
            page,
            totalPages: Math.ceil(total / limit),
            pageSize: limit,
        });
    } catch (error) {
        console.error("Fetch admin reviews error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch reviews.",
        });
    }
});

// DELETE: Remove a review during admin moderation
router.delete("/reviews/:reviewId", async (req, res) => {
    try {
        const { reviewsCollection } = getCollections();

        const { reviewId } = req.params;
        const reason =
            typeof req.body?.reason === "string"
                ? req.body.reason.trim()
                : "";

        if (!ObjectId.isValid(reviewId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid review ID.",
            });
        }

        if (!reason) {
            return res.status(400).json({
                success: false,
                message: "A removal reason is required.",
            });
        }

        const result = await reviewsCollection.deleteOne({
            _id: new ObjectId(reviewId),
        });

        if (result.deletedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "Review not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Review removed successfully.",
        });
    } catch (error) {
        console.error("Delete admin review error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to remove the review.",
        });
    }
});

/* -------------------------------------------------------------------------- */
/*                        DASHBOARD CHART STATISTICS                          */
/* -------------------------------------------------------------------------- */

// GET: Aggregated chart data — monthly sales, monthly signups, and
// product category distribution (Challenge 3: aggregation pipelines)
router.get("/stats/charts", async (req, res) => {
    try {
        const {
            usersCollection,
            productsCollection,
            ordersCollection,
        } = getCollections();

        const monthKeys = last12MonthKeys();

        const [salesRows, userRows, categoryRows] = await Promise.all([
            // (a) PAID orders grouped by createdAt. Orders without a
            // usable createdAt are excluded instead of failing the pipe.
            ordersCollection
                .aggregate([
                    {
                        $match: {
                            paymentStatus: "paid",
                            createdAt: { $type: "date" },
                        },
                    },
                    {
                        $group: {
                            _id: {
                                $dateToString: {
                                    format: "%Y-%m",
                                    date: "$createdAt",
                                },
                            },
                            orders: { $sum: 1 },
                            revenue: { $sum: "$totalAmount" },
                        },
                    },
                ])
                .toArray(),

            // (b) users grouped by createdAt
            usersCollection
                .aggregate([
                    {
                        $match: {
                            createdAt: { $type: "date" },
                        },
                    },
                    {
                        $group: {
                            _id: {
                                $dateToString: {
                                    format: "%Y-%m",
                                    date: "$createdAt",
                                },
                            },
                            count: { $sum: 1 },
                        },
                    },
                ])
                .toArray(),

            // (c) products grouped by category, biggest first
            productsCollection
                .aggregate([
                    {
                        $group: {
                            _id: {
                                $ifNull: [
                                    "$category",
                                    "Uncategorized",
                                ],
                            },
                            count: { $sum: 1 },
                        },
                    },
                    { $sort: { count: -1 } },
                    {
                        $project: {
                            _id: 0,
                            category: "$_id",
                            count: 1,
                        },
                    },
                ])
                .toArray(),
        ]);

        const salesByMonth = new Map(
            salesRows.map((row) => [row._id, row])
        );

        const usersByMonth = new Map(
            userRows.map((row) => [row._id, row])
        );

        // Zero-fill the last 12 months (current month included)
        const monthlySales = monthKeys.map((month) => {
            const row = salesByMonth.get(month);

            return {
                month,
                orders: row?.orders || 0,
                revenue: Number((row?.revenue || 0).toFixed(2)),
            };
        });

        const monthlyUsers = monthKeys.map((month) => ({
            month,
            count: usersByMonth.get(month)?.count || 0,
        }));

        return res.status(200).json({
            success: true,
            monthlySales,
            monthlyUsers,
            categoryDistribution: categoryRows,
        });
    } catch (error) {
        console.error("Admin chart stats error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch chart statistics.",
        });
    }
});

export default router;