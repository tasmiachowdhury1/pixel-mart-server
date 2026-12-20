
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

export default router;
