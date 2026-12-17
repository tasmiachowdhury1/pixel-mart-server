
import dotenv from "dotenv";
import { connectDB, getDB } from "./config.js";

dotenv.config();

const creators = [
    {
        sellerId: "sample-seller-001",
        sellerName: "Pixel Creator",
        sellerImage: "https://i.pravatar.cc/150?img=12",
        products: [
            "minimal-portfolio-template",
            "modern-dashboard-ui-kit",
            "ecommerce-source-code",
        ],
    },
    {
        sellerId: "sample-seller-002",
        sellerName: "Creative Studio",
        sellerImage: "https://i.pravatar.cc/150?img=47",
        products: [
            "social-media-templates",
            "business-presentation-slides",
            "modern-ebook-template",
        ],
    },
    {
        sellerId: "sample-seller-003",
        sellerName: "Design Master",
        sellerImage: "https://i.pravatar.cc/150?img=32",
        products: [
            "developer-portfolio-ui",
            "lightroom-presets",
            "restaurant-website-template",
        ],
    },
    {
        sellerId: "sample-seller-004",
        sellerName: "Digital Expert",
        sellerImage: "https://i.pravatar.cc/150?img=49",
        products: [
            "javascript-learning-notes",
            "mobile-app-ui-kit",
            "brand-identity-bundle",
        ],
    },
];

const seedCreators = async () => {
    try {
        await connectDB();

        const db = getDB();
        const productsCollection = db.collection("products");

        for (const creator of creators) {
            const result = await productsCollection.updateMany(
                {
                    slug: { $in: creator.products },
                    isDemo: true,
                },
                {
                    $set: {
                        sellerId: creator.sellerId,
                        sellerName: creator.sellerName,
                        sellerImage: creator.sellerImage,
                    },
                }
            );

            console.log(
                `${creator.sellerName}: ${result.modifiedCount} products updated`
            );
        }

        console.log("Demo creators seeded successfully!");
    } catch (error) {
        console.error("Failed to seed creators:", error);
    }
};

seedCreators();
