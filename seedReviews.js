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

        // Get 12 approved products
        const products = await productsCollection
            .find({ status: "approved" })
            .limit(12)
            .toArray();

        if (products.length === 0) {
            console.log("No approved products found. Seed products first.");
            return;
        }

        // Sample reviewers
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
            {
                reviewerName: "Ayesha Rahman",
                reviewerImage: "https://i.pravatar.cc/150?img=45",
                rating: 5,
                comment:
                    "Beautifully designed and very easy to customize. I would definitely recommend it!",
            },
            {
                reviewerName: "Mehedi Hasan",
                reviewerImage: "https://i.pravatar.cc/150?img=11",
                rating: 4,
                comment:
                    "A helpful resource with excellent quality. It made my work much easier.",
            },
        ];

        const reviews = [];

        // Create 3 reviews for each product
        products.forEach((product, index) => {
            for (let i = 0; i < 3; i++) {
                const reviewer =
                    sampleReviews[(index * 3 + i) % sampleReviews.length];

                reviews.push({
                    productId: product._id,
                    reviewerName: reviewer.reviewerName,
                    reviewerImage: reviewer.reviewerImage,
                    rating: reviewer.rating,
                    comment: reviewer.comment,
                    createdAt: new Date(
                        Date.now() - (index * 3 + i) * 86400000
                    ),
                    isDemo: true,
                });
            }
        });

        // Remove only previously seeded demo reviews
        await reviewsCollection.deleteMany({
            isDemo: true,
        });

        // Insert new demo reviews
        await reviewsCollection.insertMany(reviews);

        console.log(
            `${reviews.length} demo reviews inserted for ${products.length} products!`
        );

    } catch (error) {
        console.error("Review seeding failed:", error);
    }
};

seedReviews();