
import dotenv from "dotenv";
import { connectDB } from "./config.js";
import { getCollections } from "./collections.js";

dotenv.config();

const seedReviews = async () => {
    try {
        await connectDB();

        const {
            productsCollection,
            reviewsCollection,
        } = getCollections();

        // Get approved products
        const products = await productsCollection
            .find({ status: "approved" })
            .limit(4)
            .toArray();

        if (products.length === 0) {
            console.log("No approved products found. Seed products first.");
            return;
        }

        const sampleReviews = [
            {
                reviewerName: "Sarah Ahmed",
                reviewerImage: "https://i.pravatar.cc/150?img=47",
                rating: 5,
                comment:
                    "Amazing quality! The design was clean, professional, and exactly what I needed for my project.",
            },
            {
                reviewerName: "Daniel Smith",
                reviewerImage: "https://i.pravatar.cc/150?img=12",
                rating: 5,
                comment:
                    "Excellent digital product with great attention to detail. Everything was easy to use.",
            },
            {
                reviewerName: "Nusrat Jahan",
                reviewerImage: "https://i.pravatar.cc/150?img=44",
                rating: 4,
                comment:
                    "Really useful resource. It saved me a lot of time and helped improve my creative workflow.",
            },
            {
                reviewerName: "Michael Brown",
                reviewerImage: "https://i.pravatar.cc/150?img=13",
                rating: 5,
                comment:
                    "Great value for money. The product was well organized and delivered exactly what it promised.",
            },
        ];

        // Create reviews for the approved products
        const reviews = products.map((product, index) => ({
            productId: product._id,
            reviewerName: sampleReviews[index].reviewerName,
            reviewerImage: sampleReviews[index].reviewerImage,
            rating: sampleReviews[index].rating,
            comment: sampleReviews[index].comment,
            createdAt: new Date(),
        }));

        // Prevent duplicate seeded reviews
        const existingReviews = await reviewsCollection
            .find({
                productId: { $in: products.map((product) => product._id) },
                reviewerName: {
                    $in: sampleReviews.map((review) => review.reviewerName),
                },
            })
            .toArray();

        const existingKeys = new Set(
            existingReviews.map(
                (review) => `${review.productId}_${review.reviewerName}`
            )
        );

        const newReviews = reviews.filter(
            (review) =>
                !existingKeys.has(
                    `${review.productId}_${review.reviewerName}`
                )
        );

        if (newReviews.length === 0) {
            console.log("Seed reviews already exist.");
            return;
        }

        await reviewsCollection.insertMany(newReviews);

        console.log(`${newReviews.length} sample reviews inserted!`);

    } catch (error) {
        console.error("Review seeding failed:", error);
    }
};

seedReviews();
