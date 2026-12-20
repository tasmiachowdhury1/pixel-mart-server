import express from "express";
import { ObjectId } from "mongodb";
import { getCollections } from "../collections.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

// Verify that the logged-in user is an admin
const verifyAdmin = async (req, res, next) => {
    try {
        const { usersCollection } = getCollections();
        const userId = String(req.user.id);

        if (!ObjectId.isValid(userId)) {
            return res.status(401).json({
                success: false,
                message: "Invalid user session.",
            });
        }

        const admin = await usersCollection.findOne(
            { _id: new ObjectId(userId) },
            { projection: { role: 1 } }
        );

        if (!admin || admin.role !== "admin") {
            return res.status(403).json({
                success: false,
                message: "Admin access required.",
            });
        }

        next();
    } catch (error) {
        console.error("Admin verification error:", error);

        return res.status(500).json({
            success: false,
            message: "Admin verification failed.",
        });
    }
};

// All routes below require authentication and admin permission
router.use(authMiddleware, verifyAdmin);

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

export default router;