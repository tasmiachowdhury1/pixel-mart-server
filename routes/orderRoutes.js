
import express from "express";
import { getCollections } from "../collections.js";

const router = express.Router();

// Create a new order
// Check orders API
router.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Orders API is working!",
    });
});
router.post("/", async (req, res) => {
    try {
        const { ordersCollection } = getCollections();

        const {
            buyerId,
            buyerName,
            buyerEmail,
            items,
            totalAmount,
        } = req.body;

        if (
            !buyerId ||
            !buyerName ||
            !buyerEmail ||
            !Array.isArray(items) ||
            items.length === 0 ||
            !Number.isFinite(Number(totalAmount)) ||
            Number(totalAmount) <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide valid order information.",
            });
        }

        const order = {
            buyerId,
            buyerName,
            buyerEmail,
            items,
            totalAmount: Number(totalAmount),
            paymentStatus: "pending",
            orderStatus: "pending",
            createdAt: new Date(),
            updatedAt: new Date(),
        };

        const result = await ordersCollection.insertOne(order);

        res.status(201).json({
            success: true,
            message: "Order created successfully.",
            data: {
                ...order,
                _id: result.insertedId,
            },
        });

    } catch (error) {
        console.error("Create order error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to create order.",
        });
    }
});

export default router;
