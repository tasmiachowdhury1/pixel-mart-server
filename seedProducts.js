
import { MongoClient } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

const client = new MongoClient(process.env.MONGODB_URI);

const demoSeller = {
    sellerId: "sample-seller-001",
    sellerName: "Pixel Creator",
};

const products = [
    {
        name: "Modern Portfolio Template",
        slug: "modern-portfolio-template",
        shortDescription: "A clean portfolio design for developers.",
        description: "A fully responsive portfolio template with modern layouts, customizable sections and professional styling.",
        category: "Website Templates",
        thumbnail: "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=900",
        previewImages: [
            "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=1200",
            "https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=1200"
        ],
        fileKey: "demo/modern-portfolio-template.zip",
        price: 25,
        discountPrice: 20,
        fileType: "ZIP",
        fileSize: "15 MB",
        tags: ["portfolio", "website", "developer"],
        averageRating: 4.5,
        totalReviews: 12,
        totalSales: 120,
        status: "approved",
        ...demoSeller,
    },
    {
        name: "Creative Agency Website",
        slug: "creative-agency-website",
        shortDescription: "A stylish website template for creative agencies.",
        description: "A professional agency website template with service sections, project galleries and contact layouts.",
        category: "Website Templates",
        thumbnail: "https://images.unsplash.com/photo-1487014679447-9f8336841d58?w=900",
        previewImages: [
            "https://images.unsplash.com/photo-1487014679447-9f8336841d58?w=1200",
            "https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=1200"
        ],
        fileKey: "demo/creative-agency-website.zip",
        price: 35,
        discountPrice: 29,
        fileType: "ZIP",
        fileSize: "22 MB",
        tags: ["agency", "business", "website"],
        averageRating: 4.8,
        totalReviews: 18,
        totalSales: 95,
        status: "approved",
        ...demoSeller,
    },
    {
        name: "Dashboard UI Kit",
        slug: "dashboard-ui-kit",
        shortDescription: "A modern dashboard design system.",
        description: "A comprehensive dashboard UI kit with reusable components, charts, tables and navigation elements.",
        category: "UI Kits",
        thumbnail: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=900",
        previewImages: [
            "https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=1200",
            "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=1200"
        ],
        fileKey: "demo/dashboard-ui-kit.fig",
        price: 30,
        discountPrice: 24,
        fileType: "FIG",
        fileSize: "18 MB",
        tags: ["dashboard", "ui", "figma"],
        averageRating: 4.9,
        totalReviews: 24,
        totalSales: 180,
        status: "approved",
        ...demoSeller,
    },
    {
        name: "Mobile App UI Kit",
        slug: "mobile-app-ui-kit",
        shortDescription: "Beautiful mobile application screens.",
        description: "A collection of mobile application screens and reusable interface components.",
        category: "UI Kits",
        thumbnail: "https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?w=900",
        previewImages: [
            "https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?w=1200",
            "https://images.unsplash.com/photo-1551650975-87deedd944c3?w=1200"
        ],
        fileKey: "demo/mobile-app-ui-kit.fig",
        price: 22,
        fileType: "FIG",
        fileSize: "12 MB",
        tags: ["mobile", "app", "ui"],
        averageRating: 4.6,
        totalReviews: 15,
        totalSales: 85,
        status: "approved",
        ...demoSeller,
    },
    {
        name: "Abstract Illustration Pack",
        slug: "abstract-illustration-pack",
        shortDescription: "A colorful collection of abstract illustrations.",
        description: "Creative vector illustrations for websites, presentations and digital design projects.",
        category: "Graphics & Illustrations",
        thumbnail: "https://images.unsplash.com/photo-1549490349-8643362247b5?w=900",
        previewImages: [
            "https://images.unsplash.com/photo-1549490349-8643362247b5?w=1200",
            "https://images.unsplash.com/photo-1541961017774-22349e4a1262?w=1200"
        ],
        fileKey: "demo/abstract-illustrations.zip",
        price: 15,
        fileType: "ZIP",
        fileSize: "35 MB",
        tags: ["illustration", "abstract", "graphics"],
        averageRating: 4.7,
        totalReviews: 9,
        totalSales: 72,
        status: "approved",
        ...demoSeller,
    },
    {
        name: "Social Media Design Bundle",
        slug: "social-media-design-bundle",
        shortDescription: "Ready-to-use social media graphics.",
        description: "A bundle of editable social media graphics for marketing campaigns and content creators.",
        category: "Graphics & Illustrations",
        thumbnail: "https://images.unsplash.com/photo-1611162616305-c69b3fa7fbe0?w=900",
        previewImages: [
            "https://images.unsplash.com/photo-1611162616305-c69b3fa7fbe0?w=1200",
            "https://images.unsplash.com/photo-1611926653458-09294b3142bf?w=1200"
        ],
        fileKey: "demo/social-media-bundle.zip",
        price: 18,
        discountPrice: 14,
        fileType: "ZIP",
        fileSize: "28 MB",
        tags: ["social media", "marketing", "graphics"],
        averageRating: 4.4,
        totalReviews: 11,
        totalSales: 65,
        status: "approved",
        ...demoSeller,
    },
    {
        name: "React E-commerce Starter",
        slug: "react-ecommerce-starter",
        shortDescription: "A reusable React e-commerce starter project.",
        description: "A developer-friendly starter project with reusable components and a structured frontend.",
        category: "Source Code",
        thumbnail: "https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=900",
        previewImages: [
            "https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=1200",
            "https://images.unsplash.com/photo-1518770660439-4636190af475?w=1200"
        ],
        fileKey: "demo/react-ecommerce-starter.zip",
        price: 45,
        discountPrice: 39,
        fileType: "ZIP",
        fileSize: "42 MB",
        tags: ["react", "javascript", "ecommerce", "source code"],
        averageRating: 4.9,
        totalReviews: 21,
        totalSales: 210,
        status: "approved",
        ...demoSeller,
    },
    {
        name: "Node.js API Starter Kit",
        slug: "nodejs-api-starter-kit",
        shortDescription: "A structured backend starter project.",
        description: "A reusable Node.js and Express starter kit with API organization and database integration.",
        category: "Source Code",
        thumbnail: "https://images.unsplash.com/photo-1518770660439-4636190af475?w=900",
        previewImages: [
            "https://images.unsplash.com/photo-1518770660439-4636190af475?w=1200",
            "https://images.unsplash.com/photo-1555949963-aa79dcee981c?w=1200"
        ],
        fileKey: "demo/nodejs-api-starter.zip",
        price: 32,
        fileType: "ZIP",
        fileSize: "26 MB",
        tags: ["nodejs", "express", "backend", "api"],
        averageRating: 4.6,
        totalReviews: 8,
        totalSales: 54,
        status: "approved",
        ...demoSeller,
    },
    {
        name: "Complete JavaScript Guide",
        slug: "complete-javascript-guide",
        shortDescription: "A practical JavaScript learning guide.",
        description: "An educational digital book covering JavaScript fundamentals, functions, objects and modern ES6 features.",
        category: "E-books",
        thumbnail: "https://images.unsplash.com/photo-1544947950-fa07a98d237f?w=900",
        previewImages: [
            "https://images.unsplash.com/photo-1544947950-fa07a98d237f?w=1200",
            "https://images.unsplash.com/photo-1512820790803-83ca734da794?w=1200"
        ],
        fileKey: "demo/javascript-guide.pdf",
        price: 12,
        fileType: "PDF",
        fileSize: "8 MB",
        tags: ["javascript", "ebook", "programming"],
        averageRating: 4.8,
        totalReviews: 17,
        totalSales: 140,
        status: "approved",
        ...demoSeller,
    },
    {
        name: "UI Design Handbook",
        slug: "ui-design-handbook",
        shortDescription: "A guide to modern interface design.",
        description: "A practical handbook about layout, typography, spacing, colors and interface design principles.",
        category: "E-books",
        thumbnail: "https://images.unsplash.com/photo-1519682337058-a94d519337bc?w=900",
        previewImages: [
            "https://images.unsplash.com/photo-1519682337058-a94d519337bc?w=1200",
            "https://images.unsplash.com/photo-1513475382585-d06e58bcb0e0?w=1200"
        ],
        fileKey: "demo/ui-design-handbook.pdf",
        price: 16,
        discountPrice: 13,
        fileType: "PDF",
        fileSize: "11 MB",
        tags: ["design", "ui", "ebook"],
        averageRating: 4.5,
        totalReviews: 10,
        totalSales: 48,
        status: "approved",
        ...demoSeller,
    },
    {
        name: "Business Pitch Deck",
        slug: "business-pitch-deck",
        shortDescription: "A professional startup presentation template.",
        description: "A customizable pitch deck for presenting business ideas, market opportunities and financial plans.",
        category: "Presentation Templates",
        thumbnail: "https://images.unsplash.com/photo-1552664730-d307ca884978?w=900",
        previewImages: [
            "https://images.unsplash.com/photo-1552664730-d307ca884978?w=1200",
            "https://images.unsplash.com/photo-1556761175-b413da4baf72?w=1200"
        ],
        fileKey: "demo/business-pitch-deck.pptx",
        price: 20,
        fileType: "PPTX",
        fileSize: "19 MB",
        tags: ["presentation", "business", "startup"],
        averageRating: 4.7,
        totalReviews: 13,
        totalSales: 91,
        status: "approved",
        ...demoSeller,
    },
    {
        name: "Minimal Presentation Bundle",
        slug: "minimal-presentation-bundle",
        shortDescription: "Minimal and elegant presentation slides.",
        description: "A versatile presentation bundle with clean layouts for business, education and creative projects.",
        category: "Presentation Templates",
        thumbnail: "https://images.unsplash.com/photo-1455390582262-044cdead277a?w=900",
        previewImages: [
            "https://images.unsplash.com/photo-1455390582262-044cdead277a?w=1200",
            "https://images.unsplash.com/photo-1497366216548-37526070297c?w=1200"
        ],
        fileKey: "demo/minimal-presentation.pptx",
        price: 14,
        fileType: "PPTX",
        fileSize: "13 MB",
        tags: ["slides", "presentation", "minimal"],
        averageRating: 4.3,
        totalReviews: 7,
        totalSales: 39,
        status: "approved",
        ...demoSeller,
    },
];

const seedProducts = async () => {
    try {
        if (!process.env.MONGODB_URI) {
            throw new Error("MONGODB_URI is missing from .env");
        }

        await client.connect();

        const db = client.db("pixelmart");
        const productsCollection = db.collection("products");

        for (const product of products) {
            await productsCollection.updateOne(
                { name: product.name },
                {
                    $set: {
                        ...product,
                        updatedAt: new Date(),
                        isDemo: true,
                    },
                    $setOnInsert: {
                        createdAt: new Date(),
                    },
                },
                { upsert: true }
            );
        }

        console.log(`${products.length} demo products seeded successfully!`);
    } catch (error) {
        console.error("Product seeding failed:", error);
    } finally {
        await client.close();
    }
};

seedProducts();
