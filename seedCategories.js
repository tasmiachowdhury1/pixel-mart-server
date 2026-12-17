
import { MongoClient } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

const uri = process.env.MONGODB_URI;

const defaultCategories = [
    {
        name: "Website Templates",
        slug: "website-templates",
        description: "Ready-made website designs and templates.",
    },
    {
        name: "UI Kits",
        slug: "ui-kits",
        description: "User interface kits and design resources.",
    },
    {
        name: "Graphics & Illustrations",
        slug: "graphics-illustrations",
        description: "Digital graphics, illustrations, and creative assets.",
    },
    {
        name: "Source Code",
        slug: "source-code",
        description: "Reusable source code and development projects.",
    },
    {
        name: "E-books",
        slug: "e-books",
        description: "Digital books, guides, and educational resources.",
    },
    {
        name: "Presentation Templates",
        slug: "presentation-templates",
        description: "Professional presentation and slide templates.",
    },
];

const seedCategories = async () => {
    const client = new MongoClient(uri);

    try {
        await client.connect();

        const db = client.db("pixelmart");
        const categoriesCollection = db.collection("categories");

        for (const category of defaultCategories) {
            await categoriesCollection.updateOne(
                { slug: category.slug },
                {
                    $setOnInsert: {
                        ...category,
                        isActive: true,
                        createdAt: new Date(),
                    },
                },
                { upsert: true }
            );
        }

        console.log("Default categories added successfully!");
    } catch (error) {
        console.error("Category seeding failed:", error);
    } finally {
        await client.close();
    }
};

seedCategories();
