
import express from "express";
import { ObjectId } from "mongodb";
import { getCollections } from "../collections.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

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