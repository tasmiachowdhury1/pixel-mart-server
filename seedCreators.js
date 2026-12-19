
import dotenv from "dotenv";
import { connectDB, getDB } from "./config.js";

dotenv.config();

const creators = [
    {
        sellerId: "sample-seller-001",
        sellerName: "Pixel Creator",
        sellerImage: "https://i.pravatar.cc/150?img=12",
        productCount: 4,
    },
    {
        sellerId: "sample-seller-002",
        sellerName: "Sarah Ahmed",
        sellerImage: "https://i.pravatar.cc/150?img=47",
        productCount: 3,
    },
    {
        sellerId: "sample-seller-003",
        sellerName: "Nowrin Chowdhury",
        sellerImage: "https://i.pravatar.cc/150?img=32",
        productCount: 3,
    },
    {
        sellerId: "sample-seller-004",
        sellerName: "Tabbassum Rahman Minha",
        sellerImage: "https://i.pravatar.cc/150?img=49",
        productCount: 2,
    },
    {
        sellerId: "sample-seller-005",
        sellerName: "Fahim Rahman",
        sellerImage: "https://i.pravatar.cc/150?img=68",
        productCount: 2,
    },
    {
        sellerId: "sample-seller-006",
        sellerName: "Ayesha Rahman",
        sellerImage: "https://i.pravatar.cc/150?img=44",
        productCount: 2,
    },
    {
        sellerId: "sample-seller-007",
        sellerName: "Scott Smith",
        sellerImage: "https://i.pravatar.cc/150?img=15",
        productCount: 1,
    },
    {
        sellerId: "sample-seller-008",
        sellerName: "Diana Johnson",
        sellerImage: "https://i.pravatar.cc/150?img=25",
        productCount: 1,
    },
    {
        sellerId: "sample-seller-009",
        sellerName: "Tanvir Hossain",
        sellerImage: "https://i.pravatar.cc/150?img=33",
        productCount: 1,
    },
    {
        sellerId: "sample-seller-010",
        sellerName: "Mim Akter",
        sellerImage: "https://i.pravatar.cc/150?img=45",
        productCount: 1,
    },
    {
        sellerId: "sample-seller-011",
        sellerName: "Lois Smith",
        sellerImage: "https://i.pravatar.cc/150?img=52",
        productCount: 1,
    },
    {
        sellerId: "sample-seller-012",
        sellerName: "Jankar Mahmub",
        sellerImage: "https://i.pravatar.cc/150?img=56",
        productCount: 2,
    },
];

const seedCreators = async () => {
    try {
        await connectDB();

        const db = getDB();
        const productsCollection = db.collection("products");

        // Get all approved demo products
        const products = await productsCollection
            .find({
                isDemo: true,
                status: "approved",
            })
            .sort({
                createdAt: 1,
                _id: 1,
            })
            .toArray();

        // Calculate expected product count
        const expectedTotal = creators.reduce(
            (total, creator) => total + creator.productCount,
            0
        );

        if (products.length !== expectedTotal) {
            console.log(
                `Expected ${expectedTotal} products, but found ${products.length}.`
            );
            console.log("No products were updated.");
            return;
        }

        let productIndex = 0;

        // Assign products to creators
        for (const creator of creators) {
            const assignedProducts = products.slice(
                productIndex,
                productIndex + creator.productCount
            );

            for (const product of assignedProducts) {
                await productsCollection.updateOne(
                    {
                        _id: product._id,
                    },
                    {
                        $set: {
                            sellerId: creator.sellerId,
                            sellerName: creator.sellerName,
                            sellerImage: creator.sellerImage,
                        },
                    }
                );
            }

            productIndex += creator.productCount;

            console.log(
                `${creator.sellerName}: ${assignedProducts.length} products assigned`
            );
        }

        console.log("--------------------------------");
        console.log("All 23 products assigned successfully!");
        console.log("Total creators:", creators.length);
        console.log("Total products:", products.length);

    } catch (error) {
        console.error("Failed to seed creators:", error);
    }
};

seedCreators();
