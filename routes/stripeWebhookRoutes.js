import express from "express";
import Stripe from "stripe";
import { ObjectId } from "mongodb";
import { getCollections } from "../collections.js";

const router = express.Router();

router.post(
    "/webhook",
    express.raw({ type: "application/json" }),
    async (req, res) => {
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

        const signature = req.headers["stripe-signature"];
        const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

        if (!webhookSecret) {
            console.error("STRIPE_WEBHOOK_SECRET is missing.");
            return res.status(500).send("Webhook configuration error.");
        }

        let event;

        // Verify that this request genuinely came from Stripe.
        try {
            event = stripe.webhooks.constructEvent(
                req.body,
                signature,
                webhookSecret
            );
        } catch (error) {
            console.error("Stripe webhook signature error:", error.message);
            return res.status(400).send("Invalid Stripe signature.");
        }

        try {
            const { ordersCollection, paymentsCollection } = getCollections();

            const session = event.data.object;

            // Payment successfully completed
            if (
                event.type === "checkout.session.completed" ||
                event.type === "checkout.session.async_payment_succeeded"
            ) {
                if (session.payment_status !== "paid") {
                    return res.status(200).json({
                        received: true,
                        message: "Payment is not completed yet.",
                    });
                }

                const orderId = session.metadata?.orderId;

                if (!orderId || !ObjectId.isValid(orderId)) {
                    console.error("Invalid order ID in Stripe metadata.");
                    return res.status(400).send("Invalid order metadata.");
                }

                const orderResult = await ordersCollection.updateOne(
                    {
                        _id: new ObjectId(orderId),
                        stripeSessionId: session.id,
                    },
                    {
                        $set: {
                            paymentStatus: "paid",
                            orderStatus: "completed",
                            stripePaymentIntentId:
                                typeof session.payment_intent === "string"
                                    ? session.payment_intent
                                    : session.payment_intent?.id || null,
                            paidAt: new Date(),
                            updatedAt: new Date(),
                        },
                    }
                );

                if (orderResult.matchedCount === 0) {
                    console.error("Matching PixelMart order not found:", orderId);
                    return res.status(500).send("Order not found.");
                }

                await paymentsCollection.updateOne(
                    { stripeSessionId: session.id },
                    {
                        $set: {
                            stripePaymentIntentId:
                                typeof session.payment_intent === "string"
                                    ? session.payment_intent
                                    : session.payment_intent?.id || null,
                            paymentStatus: "paid",
                            paidAt: new Date(),
                            updatedAt: new Date(),
                        },
                    }
                );
            }

            // Checkout session expired
            if (event.type === "checkout.session.expired") {
                await ordersCollection.updateOne(
                    { stripeSessionId: session.id, paymentStatus: "pending" },
                    {
                        $set: {
                            paymentStatus: "expired",
                            orderStatus: "cancelled",
                            updatedAt: new Date(),
                        },
                    }
                );

                await paymentsCollection.updateOne(
                    { stripeSessionId: session.id, paymentStatus: "pending" },
                    {
                        $set: {
                            paymentStatus: "expired",
                            updatedAt: new Date(),
                        },
                    }
                );
            }

            // Delayed payment failed
            if (event.type === "checkout.session.async_payment_failed") {
                await ordersCollection.updateOne(
                    { stripeSessionId: session.id, paymentStatus: "pending" },
                    {
                        $set: {
                            paymentStatus: "failed",
                            orderStatus: "cancelled",
                            updatedAt: new Date(),
                        },
                    }
                );

                await paymentsCollection.updateOne(
                    { stripeSessionId: session.id, paymentStatus: "pending" },
                    {
                        $set: {
                            paymentStatus: "failed",
                            updatedAt: new Date(),
                        },
                    }
                );
            }

            return res.status(200).json({ received: true });
        } catch (error) {
            console.error("Stripe webhook processing error:", error);
            return res.status(500).send("Webhook processing failed.");
        }
    }
);

export default router;