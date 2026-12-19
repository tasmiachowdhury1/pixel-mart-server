import express from "express";
import { ObjectId } from "mongodb";
import Stripe from "stripe";
import { getCollections } from "../collections.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

const getStripe = () => {
    if (!process.env.STRIPE_SECRET_KEY) {
        throw new Error("STRIPE_SECRET_KEY is missing.");
    }

    return new Stripe(process.env.STRIPE_SECRET_KEY);
};

// Check orders API
router.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Orders API is working!",
    });
});

// Get logged-in buyer's paid orders and dashboard statistics
router.get("/my-orders", authMiddleware, async (req, res) => {
    try {
        const { ordersCollection } = getCollections();
        const buyerId = String(req.user.id);

        const orders = await ordersCollection
            .find({
                buyerId,
                paymentStatus: "paid",
            })
            .sort({ createdAt: -1 })
            .toArray();

        // Calculate buyer statistics using MongoDB aggregation
        const statsResult = await ordersCollection.aggregate([
            {
                $match: {
                    buyerId,
                    paymentStatus: "paid",
                },
            },
            {
                $facet: {
                    spending: [
                        {
                            $group: {
                                _id: null,
                                totalSpent: {
                                    $sum: "$totalAmount",
                                },
                            },
                        },
                    ],
                    downloads: [
                        {
                            $unwind: "$items",
                        },
                        {
                            $group: {
                                _id: null,
                                productIds: {
                                    $addToSet: "$items.productId",
                                },
                            },
                        },
                        {
                            $project: {
                                _id: 0,
                                downloadableProducts: {
                                    $size: "$productIds",
                                },
                            },
                        },
                    ],
                },
            },
        ]).toArray();

        const stats = statsResult[0];

        const totalSpent =
            stats.spending[0]?.totalSpent || 0;

        const downloadableProducts =
            stats.downloads[0]?.downloadableProducts || 0;

        return res.status(200).json({
            success: true,
            count: orders.length,
            totalSpent,
            downloadableProducts,
            data: orders,
        });

    } catch (error) {
        console.error("Failed to fetch buyer orders:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch purchases.",
        });
    }
});

// Create Stripe Checkout Session
router.post("/checkout-session", authMiddleware, async (req, res) => {
    let orderId;

    try {
        const stripe = getStripe();

        const {
            productsCollection,
            ordersCollection,
            paymentsCollection,
        } = getCollections();

        const { productId } = req.body;

        if (!productId || !ObjectId.isValid(productId)) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid product ID.",
            });
        }

        const buyerId = req.user.id;
        const buyerName = req.user.name;
        const buyerEmail = req.user.email;

        if (!buyerId || !buyerEmail) {
            return res.status(401).json({
                success: false,
                message: "Your account information is incomplete.",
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

        const originalPrice = Number(product.price);
        const discountPrice = Number(product.discountPrice);

        const finalPrice =
            Number.isFinite(discountPrice) &&
                discountPrice > 0 &&
                discountPrice < originalPrice
                ? discountPrice
                : originalPrice;

        if (!Number.isFinite(finalPrice) || finalPrice <= 0) {
            return res.status(400).json({
                success: false,
                message: "This product has an invalid price.",
            });
        }

        const amountInCents = Math.round(finalPrice * 100);

        if (amountInCents < 1) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment amount.",
            });
        }

        const clientUrl = (
            process.env.CLIENT_URL || "http://localhost:3000"
        ).replace(/\/+$/, "");

        const order = {
            buyerId,
            buyerName,
            buyerEmail,
            items: [
                {
                    productId: product._id.toString(),
                    name: product.name,
                    thumbnail: product.thumbnail || "",
                    category: product.category || "",
                    price: finalPrice,
                    originalPrice,
                    fileType: product.fileType || "",
                    fileSize: product.fileSize || "",
                    sellerName: product.sellerName || "",
                    quantity: 1,
                },
            ],
            totalAmount: finalPrice,
            currency: "USD",
            paymentStatus: "pending",
            orderStatus: "pending",
            createdAt: new Date(),
            updatedAt: new Date(),
        };

        const orderResult = await ordersCollection.insertOne(order);
        orderId = orderResult.insertedId;

        const checkoutSession = await stripe.checkout.sessions.create({
            mode: "payment",
            allowed_payment_method_types: ["card"],
            customer_email: buyerEmail,
            line_items: [
                {
                    price_data: {
                        currency: "usd",
                        product_data: {
                            name: product.name,
                            description: product.shortDescription || undefined,
                            images: product.thumbnail
                                ? [product.thumbnail]
                                : [],
                        },
                        unit_amount: amountInCents,
                    },
                    quantity: 1,
                },
            ],
            metadata: {
                orderId: orderId.toString(),
                buyerId: buyerId.toString(),
            },
            success_url: `${clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${clientUrl}/payment/cancelled?orderId=${orderId.toString()}`,
        });

        await ordersCollection.updateOne(
            { _id: orderId },
            {
                $set: {
                    stripeSessionId: checkoutSession.id,
                    updatedAt: new Date(),
                },
            }
        );

        await paymentsCollection.insertOne({
            orderId,
            buyerId,
            buyerEmail,
            stripeSessionId: checkoutSession.id,
            stripePaymentIntentId: null,
            amount: finalPrice,
            amountInCents,
            currency: "USD",
            paymentStatus: "pending",
            createdAt: new Date(),
            updatedAt: new Date(),
        });

        return res.status(201).json({
            success: true,
            message: "Stripe Checkout Session created.",
            checkoutUrl: checkoutSession.url,
            orderId: orderId.toString(),
        });

    } catch (error) {
        console.error("Stripe Checkout Session error:", error);

        if (orderId) {
            try {
                const { ordersCollection } = getCollections();

                await ordersCollection.updateOne(
                    { _id: orderId },
                    {
                        $set: {
                            paymentStatus: "failed",
                            updatedAt: new Date(),
                        },
                    }
                );
            } catch (updateError) {
                console.error("Order update error:", updateError);
            }
        }

        return res.status(500).json({
            success: false,
            message: "Unable to start payment. Please try again.",
        });
    }
});

// Verify Stripe Payment
router.get("/verify-payment", authMiddleware, async (req, res) => {
    try {
        const stripe = getStripe();

        const { ordersCollection, paymentsCollection } = getCollections();

        const sessionId = req.query.session_id;

        if (!sessionId || typeof sessionId !== "string") {
            return res.status(400).json({
                success: false,
                paid: false,
                message: "A valid Stripe session ID is required.",
            });
        }

        const session = await stripe.checkout.sessions.retrieve(sessionId);

        const buyerId = String(req.user.id);

        const order = await ordersCollection.findOne({
            stripeSessionId: session.id,
            buyerId,
        });

        if (!order) {
            return res.status(404).json({
                success: false,
                paid: false,
                message: "Order not found or access denied.",
            });
        }

        if (
            session.mode !== "payment" ||
            session.metadata?.orderId !== order._id.toString() ||
            session.metadata?.buyerId !== buyerId ||
            session.currency !== "usd" ||
            session.amount_total !== Math.round(order.totalAmount * 100)
        ) {
            return res.status(400).json({
                success: false,
                paid: false,
                message: "Payment information could not be verified.",
            });
        }

        if (session.payment_status !== "paid") {
            return res.status(200).json({
                success: true,
                paid: false,
                message: "Stripe has not confirmed the payment yet.",
            });
        }

        const paymentIntentId =
            typeof session.payment_intent === "string"
                ? session.payment_intent
                : session.payment_intent?.id || null;

        await ordersCollection.updateOne(
            {
                _id: order._id,
                buyerId,
                stripeSessionId: session.id,
            },
            {
                $set: {
                    paymentStatus: "paid",
                    orderStatus: "completed",
                    stripePaymentIntentId: paymentIntentId,
                    paidAt: new Date(),
                    updatedAt: new Date(),
                },
            }
        );

        await paymentsCollection.updateOne(
            {
                stripeSessionId: session.id,
                orderId: order._id,
                buyerId,
            },
            {
                $set: {
                    paymentStatus: "paid",
                    stripePaymentIntentId: paymentIntentId,
                    paidAt: new Date(),
                    updatedAt: new Date(),
                },
            }
        );

        return res.status(200).json({
            success: true,
            paid: true,
            message: "Payment verified successfully.",
        });

    } catch (error) {
        console.error("Payment verification error:", error);

        return res.status(500).json({
            success: false,
            paid: false,
            message: "Unable to verify your payment.",
        });
    }
});

export default router;