
import { MongoClient } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

const client = new MongoClient(process.env.MONGODB_URI);

const products = [
    {
        name: "Minimal Portfolio Website Template",
        slug: "minimal-portfolio-template",
        shortDescription: "A clean and modern portfolio template for creative professionals.",
        description: "A responsive portfolio website template for designers, developers, and freelancers.",
        category: "Website Templates",
        thumbnail: "https://images.unsplash.com/photo-1467232004584-a241de8bcf5d",
        previewImages: [
            "https://images.unsplash.com/photo-1467232004584-a241de8bcf5d",
            "https://images.unsplash.com/photo-1498050108023-c5249f4df085",
        ],
        fileKey: "demo/minimal-portfolio.zip",
        price: 29,
        discountPrice: 19,
        fileType: "ZIP",
        fileSize: "12 MB",
        tags: ["portfolio", "website", "minimal", "personal"],
        averageRating: 4.8,
        totalReviews: 24,
        totalSales: 156,
    },
    {
        name: "Modern Dashboard UI Kit",
        slug: "modern-dashboard-ui-kit",
        shortDescription: "A beautiful dashboard UI kit for modern web applications.",
        description: "A complete dashboard UI kit with reusable components and layouts.",
        category: "UI Kits",
        thumbnail: "https://images.unsplash.com/photo-1551288049-bebda4e38f71",
        previewImages: [
            "https://images.unsplash.com/photo-1551288049-bebda4e38f71",
            "https://images.unsplash.com/photo-1460925895917-afdab827c52f",
        ],
        fileKey: "demo/dashboard-ui-kit.zip",
        price: 39,
        fileType: "FIG",
        fileSize: "25 MB",
        tags: ["dashboard", "ui", "figma", "admin"],
        averageRating: 4.9,
        totalReviews: 18,
        totalSales: 132,
    },
    {
        name: "E-commerce Website Source Code",
        slug: "ecommerce-source-code",
        shortDescription: "Ready-to-customize e-commerce website source code.",
        description: "A responsive e-commerce project with product listings and shopping features.",
        category: "Source Code",
        thumbnail: "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d",
        previewImages: [
            "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d",
            "https://images.unsplash.com/photo-1555529669-e69e7aa0ba9a",
        ],
        fileKey: "demo/ecommerce-source.zip",
        price: 49,
        fileType: "ZIP",
        fileSize: "35 MB",
        tags: ["ecommerce", "source code", "web development"],
        averageRating: 4.7,
        totalReviews: 31,
        totalSales: 210,
    },
    {
        name: "Creative Social Media Templates",
        slug: "social-media-templates",
        shortDescription: "Eye-catching social media templates for brands.",
        description: "Editable social media templates for Instagram and other platforms.",
        category: "Graphics & Illustrations",
        thumbnail: "https://images.unsplash.com/photo-1611162617474-5b21e879e113",
        previewImages: [
            "https://images.unsplash.com/photo-1611162617474-5b21e879e113",
            "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe",
        ],
        fileKey: "demo/social-media-templates.zip",
        price: 15,
        discountPrice: 12,
        fileType: "PSD",
        fileSize: "18 MB",
        tags: ["social media", "instagram", "graphics"],
        averageRating: 4.6,
        totalReviews: 15,
        totalSales: 98,
    },
    {
        name: "Business Presentation Slides",
        slug: "business-presentation-slides",
        shortDescription: "Professional presentation slides for business projects.",
        description: "A collection of modern and editable presentation slides.",
        category: "Presentation Templates",
        thumbnail: "https://images.unsplash.com/photo-1552664730-d307ca884978",
        previewImages: [
            "https://images.unsplash.com/photo-1552664730-d307ca884978",
            "https://images.unsplash.com/photo-1553877522-43269d4ea984",
        ],
        fileKey: "demo/business-slides.zip",
        price: 22,
        fileType: "PPTX",
        fileSize: "8 MB",
        tags: ["presentation", "business", "slides"],
        averageRating: 4.8,
        totalReviews: 20,
        totalSales: 115,
    },
    {
        name: "Modern E-book Template",
        slug: "modern-ebook-template",
        shortDescription: "A stylish e-book template for authors and creators.",
        description: "A professionally designed e-book template with editable layouts.",
        category: "E-books",
        thumbnail: "https://images.unsplash.com/photo-1544947950-fa07a98d237f",
        previewImages: [
            "https://images.unsplash.com/photo-1544947950-fa07a98d237f",
            "https://images.unsplash.com/photo-1512820790803-83ca734da794",
        ],
        fileKey: "demo/ebook-template.zip",
        price: 18,
        fileType: "PDF",
        fileSize: "6 MB",
        tags: ["ebook", "book", "publishing"],
        averageRating: 4.5,
        totalReviews: 12,
        totalSales: 74,
    },
    {
        name: "Developer Portfolio UI Kit",
        slug: "developer-portfolio-ui",
        shortDescription: "Portfolio UI components designed for developers.",
        description: "A reusable UI kit for building developer portfolio websites.",
        category: "UI Kits",
        thumbnail: "https://images.unsplash.com/photo-1516321318423-f06f85e504b3",
        previewImages: [
            "https://images.unsplash.com/photo-1516321318423-f06f85e504b3",
            "https://images.unsplash.com/photo-1519389950473-47ba0277781c",
        ],
        fileKey: "demo/developer-ui.zip",
        price: 25,
        fileType: "FIG",
        fileSize: "14 MB",
        tags: ["developer", "portfolio", "ui kit"],
        averageRating: 4.7,
        totalReviews: 16,
        totalSales: 89,
    },
    {
        name: "Photography Lightroom Presets",
        slug: "lightroom-presets",
        shortDescription: "Beautiful presets for professional photography editing.",
        description: "A collection of Lightroom presets for different photography styles.",
        category: "Graphics & Illustrations",
        thumbnail: "https://images.unsplash.com/photo-1452587925148-ce544e77e70d",
        previewImages: [
            "https://images.unsplash.com/photo-1452587925148-ce544e77e70d",
            "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee",
        ],
        fileKey: "demo/lightroom-presets.zip",
        price: 12,
        discountPrice: 9,
        fileType: "ZIP",
        fileSize: "5 MB",
        tags: ["photography", "lightroom", "presets"],
        averageRating: 4.9,
        totalReviews: 27,
        totalSales: 245,
    },
    {
        name: "Restaurant Website Template",
        slug: "restaurant-website-template",
        shortDescription: "A modern website template for restaurants and cafes.",
        description: "A responsive restaurant website with menu and contact sections.",
        category: "Website Templates",
        thumbnail: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4",
        previewImages: [
            "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4",
            "https://images.unsplash.com/photo-1414235077428-338989a2e8c0",
        ],
        fileKey: "demo/restaurant-template.zip",
        price: 32,
        fileType: "ZIP",
        fileSize: "16 MB",
        tags: ["restaurant", "website", "food"],
        averageRating: 4.6,
        totalReviews: 14,
        totalSales: 67,
    },
    {
        name: "JavaScript Learning Notes",
        slug: "javascript-learning-notes",
        shortDescription: "Helpful JavaScript notes for beginner developers.",
        description: "A structured collection of JavaScript learning notes and examples.",
        category: "E-books",
        thumbnail: "https://images.unsplash.com/photo-1515879218367-8466d910aaa4",
        previewImages: [
            "https://images.unsplash.com/photo-1515879218367-8466d910aaa4",
            "https://images.unsplash.com/photo-1516321318423-f06f85e504b3",
        ],
        fileKey: "demo/javascript-notes.pdf",
        price: 10,
        fileType: "PDF",
        fileSize: "4 MB",
        tags: ["javascript", "programming", "learning"],
        averageRating: 4.8,
        totalReviews: 22,
        totalSales: 178,
    },
    {
        name: "Mobile App UI Design Kit",
        slug: "mobile-app-ui-kit",
        shortDescription: "A clean mobile app UI kit for modern applications.",
        description: "A collection of mobile app screens and reusable UI components.",
        category: "UI Kits",
        thumbnail: "https://images.unsplash.com/photo-1512941937669-90a1b58e7e9",
        previewImages: [
            "https://images.unsplash.com/photo-1512941937669-90a1b58e7e9",
            "https://images.unsplash.com/photo-1551650975-87deedd944c3",
        ],
        fileKey: "demo/mobile-ui-kit.zip",
        price: 35,
        fileType: "FIG",
        fileSize: "20 MB",
        tags: ["mobile", "app", "ui", "figma"],
        averageRating: 4.7,
        totalReviews: 19,
        totalSales: 103,
    },
    {
        name: "Brand Identity Design Bundle",
        slug: "brand-identity-bundle",
        shortDescription: "A complete branding bundle for creative businesses.",
        description: "Logo, typography, and branding assets for building a consistent brand identity.",
        category: "Graphics & Illustrations",
        thumbnail: "https://images.unsplash.com/photo-1634942536790-2539db3c1be4",
        previewImages: [
            "https://images.unsplash.com/photo-1634942536790-2539db3c1be4",
            "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d",
        ],
        fileKey: "demo/brand-identity.zip",
        price: 28,
        fileType: "AI",
        fileSize: "22 MB",
        tags: ["branding", "logo", "identity"],
        averageRating: 4.8,
        totalReviews: 17,
        totalSales: 121,
    },
];

const seedProducts = async () => {
    try {
        await client.connect();

        const database = client.db("pixelmart");
        const productsCollection = database.collection("products");

        const sellerId = "sample-seller-001";
        const sellerName = "Pixel Creator";
        const sellerImage = "https://i.pravatar.cc/150?img=12";

        for (const product of products) {
            await productsCollection.updateOne(
                { slug: product.slug },
                {
                    $set: {
                        ...product,
                        sellerId,
                        sellerName,
                        sellerImage,
                        status: "approved",
                        isDemo: true,
                        updatedAt: new Date(),
                    },
                    $setOnInsert: {
                        createdAt: new Date(),
                    },
                },
                { upsert: true }
            );
        }

        console.log("12 demo products seeded successfully!");
    } catch (error) {
        console.error("Failed to seed products:", error);
    } finally {
        await client.close();
    }
};

seedProducts();
