
import express from "express";
import { ObjectId } from "mongodb";
import Stripe from "stripe";
import { getCollections } from "../collections.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

// Check orders API
router.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Orders API is working!",
    });
});

// Create Stripe Checkout Session
router.post("/checkout-session", authMiddleware, async (req, res) => {
    let orderId;

    try {
        if (!process.env.STRIPE_SECRET_KEY) {
            throw new Error("STRIPE_SECRET_KEY is missing.");
        }

        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

        const { productsCollection, ordersCollection, paymentsCollection } =
            getCollections();

        const { productId } = req.body;

        // Validate product ID
        if (!productId || !ObjectId.isValid(productId)) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid product ID.",
            });
        }

        // Get buyer details from the verified Better Auth session
        const buyerId = req.user.id;
        const buyerName = req.user.name;
        const buyerEmail = req.user.email;

        if (!buyerId || !buyerEmail) {
            return res.status(401).json({
                success: false,
                message: "Your account information is incomplete.",
            });
        }

        // Find the approved product in MongoDB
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

        // Calculate the actual price on the backend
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

        // Stripe requires amounts in cents
        const amountInCents = Math.round(finalPrice * 100);

        if (amountInCents < 1) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment amount.",
            });
        }

        const clientUrl = process.env.CLIENT_URL || "http://localhost:3000";

        // Create pending order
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

        // Create Stripe Checkout Session
        const checkoutSession = await stripe.checkout.sessions.create({
            mode: "payment",

            payment_method_types: ["card"],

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

        // Save Stripe session information
        await ordersCollection.updateOne(
            { _id: orderId },
            {
                $set: {
                    stripeSessionId: checkoutSession.id,
                    updatedAt: new Date(),
                },
            }
        );

        // Save payment record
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

        // Mark the order as failed if Stripe session creation fails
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

export default router;