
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
        ],
    },
    {
        sellerId: "sample-seller-002",
        sellerName: "Sarah Ahmed",
        sellerImage: "https://i.pravatar.cc/150?img=47",
        products: [
            "ecommerce-source-code",
            "social-media-templates",
        ],
    },
    {
        sellerId: "sample-seller-003",
        sellerName: "Nowrin Chowdhury",
        sellerImage: "https://i.pravatar.cc/150?img=32",
        products: [
            "business-presentation-slides",
            "modern-ebook-template",
        ],
    },
    {
        sellerId: "sample-seller-004",
        sellerName: "Tabbassum Rahman Minha",
        sellerImage: "https://i.pravatar.cc/150?img=49",
        products: [
            "developer-portfolio-ui",
            "lightroom-presets",
        ],
    },
    {
        sellerId: "sample-seller-005",
        sellerName: "Fahim Rahman",
        sellerImage: "https://i.pravatar.cc/150?img=68",
        products: [
            "restaurant-website-template",
            "javascript-learning-notes",
        ],
    },
    {
        sellerId: "sample-seller-006",
        sellerName: "Ayesha Rahman",
        sellerImage: "https://i.pravatar.cc/150?img=44",
        products: [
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
