
import express from "express";
import { getCollections } from "../collections.js";

const router = express.Router();

const GEMINI_TIMEOUT = 10000;
const GEMINI_MODEL = "gemini-3.8-flash";
const MAX_RESULTS = 6;
const MAX_CANDIDATES = 200;

const PRODUCT_PROJECTION = {
    name: 1,
    category: 1,
    price: 1,
    discountPrice: 1,
    thumbnail: 1,
    shortDescription: 1,
    description: 1,
    tags: 1,
    totalSales: 1,
    averageRating: 1,
    sellerName: 1,
};

const escapeRegex = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const extractJson = (text) => {
    if (!text || typeof text !== "string") return null;

    const cleaned = text
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();

    try {
        return JSON.parse(cleaned);
    } catch {
        return null;
    }
};

const getSearchTerms = (values) => {
    const terms = values
        .flatMap((value) =>
            typeof value === "string" ? value.toLowerCase().split(/\s+/) : []
        )
        .map((word) => word.replace(/[^a-z0-9-]/g, ""))
        .filter((word) => word.length > 2);

    return [...new Set(terms)];
};

// Basic help responses when Gemini is unavailable.
const getFallbackHelpAnswer = (query) => {
    const text = query.toLowerCase();

    if (
        /\b(buy|purchase|buying|purchasing|checkout|order|payment|pay)\b/.test(text)
    ) {
        return "To buy a product on PixelMart, browse the Explore Products page and open the product you want. Review its details and price, then follow the purchase or checkout option. Complete the payment process. After a successful purchase, check your account's purchases or orders area to access your product.";
    }

    if (
        /\b(download|downloading|access)\b/.test(text) &&
        /\b(product|purchased|purchase|file|asset|item|download)\b/.test(text)
    ) {
        return "To download a product, first make sure you have purchased it. Then open your PixelMart account and look for the purchases or orders section. Find your purchased product and use its download option, if available.";
    }

    return null;
};

const getProductText = (product) => {
    const tags = Array.isArray(product.tags)
        ? product.tags.join(" ")
        : "";

    return [
        product.name,
        product.category,
        product.shortDescription,
        product.description,
        tags,
    ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
};

const rankProducts = (products, keywords, categories) => {
    return products
        .map((product) => {
            const name = String(product.name || "").toLowerCase();
            const category = String(product.category || "").toLowerCase();
            const description = String(
                product.shortDescription || product.description || ""
            ).toLowerCase();

            const tags = Array.isArray(product.tags)
                ? product.tags.join(" ").toLowerCase()
                : "";

            const searchableText = getProductText(product);

            let score = 0;
            const matchedTerms = [];

            for (const keyword of keywords) {
                if (!searchableText.includes(keyword)) continue;

                matchedTerms.push(keyword);

                if (name.includes(keyword)) score += 10;
                if (category.includes(keyword)) score += 8;
                if (tags.includes(keyword)) score += 6;
                if (description.includes(keyword)) score += 3;
            }

            for (const wantedCategory of categories) {
                if (
                    category.includes(wantedCategory) ||
                    wantedCategory.includes(category)
                ) {
                    score += 12;
                }
            }

            score += Math.min(Number(product.totalSales) || 0, 100) * 0.02;
            score += (Number(product.averageRating) || 0) * 0.5;

            const reason =
                matchedTerms.length > 0
                    ? `Matches your request through ${matchedTerms
                        .slice(0, 3)
                        .join(", ")}.`
                    : "Recommended based on its category and popularity.";

            return {
                ...product,
                id: String(product._id),
                score,
                reason,
            };
        })
        .filter((product) => product.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_RESULTS)
        .map(({ score, ...product }) => product);
};

// POST /api/ai/recommend
router.post("/recommend", async (req, res) => {
    try {
        const query =
            typeof req.body?.query === "string"
                ? req.body.query.trim()
                : "";

        if (!query) {
            return res.status(400).json({
                success: false,
                message: "Please describe what you are looking for.",
            });
        }

        if (query.length > 500) {
            return res.status(400).json({
                success: false,
                message: "Your search description is too long.",
            });
        }

        const { productsCollection } = getCollections();

        let intent = {
            intentType: "product_search",
            keywords: [],
            categories: [],
            minPrice: null,
            maxPrice: null,
            answer: "",
        };

        let aiFallback = false;

        const apiKey = process.env.GEMINI_API_KEY;

        // Step 1: Understand the user's intent using Gemini.
        if (apiKey) {
            const prompt = `
You are PixelMart's AI assistant on the Explore Products page.

PixelMart is a digital marketplace for digital products such as
website templates, UI kits, source code, graphics, illustrations,
e-books, and presentation templates.

Identify what the user wants.

There are two possible intent types:

1. "product_search"
Use this when the user wants to find, discover, recommend,
or filter digital products.

2. "marketplace_help"
Use this when the user asks questions about using PixelMart,
including how to buy, purchase, pay for, download, or access products.

Return JSON only in this exact format:

{
  "intentType": "product_search",
  "keywords": [],
  "categories": [],
  "minPrice": null,
  "maxPrice": null,
  "answer": ""
}

Rules:
- For product_search, extract relevant product keywords and categories.
- Include useful synonyms when appropriate.
- Only include prices when the user clearly mentions a budget.
- For marketplace_help, provide a short, helpful answer.
- Do not recommend products for marketplace_help.
- Do not invent product information or unsupported website features.
- For unrelated questions, use marketplace_help and politely explain
  that you can help with finding and purchasing digital products on PixelMart.
- Prices must be numbers or null.
- The answer field should be empty for product_search.

User request: ${JSON.stringify(query)}
`;

            try {
                const geminiResponse = await fetch(
                    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`,
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                        },
                        signal: AbortSignal.timeout(GEMINI_TIMEOUT),
                        body: JSON.stringify({
                            contents: [
                                {
                                    role: "user",
                                    parts: [{ text: prompt }],
                                },
                            ],
                            generationConfig: {
                                responseMimeType: "application/json",
                                temperature: 0.2,
                            },
                        }),
                    }
                );

                if (!geminiResponse.ok) {
                    const details = await geminiResponse.text();

                    console.error("Gemini API error:", {
                        status: geminiResponse.status,
                        details: details.slice(0, 1000),
                    });

                    aiFallback = true;
                } else {
                    const geminiData = await geminiResponse.json();

                    const modelText = (
                        geminiData?.candidates?.[0]?.content?.parts || []
                    )
                        .map((part) => part.text || "")
                        .join("");

                    const parsedIntent = extractJson(modelText);

                    if (
                        parsedIntent &&
                        ["product_search", "marketplace_help"].includes(
                            parsedIntent.intentType
                        )
                    ) {
                        intent = {
                            ...intent,
                            ...parsedIntent,
                        };
                    } else {
                        console.error(
                            "Invalid Gemini intent response:",
                            modelText
                        );

                        aiFallback = true;
                    }
                }
            } catch (error) {
                console.error("Gemini connection error:", error);
                aiFallback = true;
            }
        } else {
            console.warn(
                "GEMINI_API_KEY is missing. Using fallback responses."
            );

            aiFallback = true;
        }

        // Step 2: Handle marketplace help without searching products.
        const fallbackHelpAnswer = getFallbackHelpAnswer(query);

        if (
            intent.intentType === "marketplace_help" ||
            (aiFallback && fallbackHelpAnswer)
        ) {
            return res.status(200).json({
                success: true,
                responseType: "help",
                answer:
                    intent.intentType === "marketplace_help" &&
                        intent.answer?.trim()
                        ? intent.answer
                        : fallbackHelpAnswer ||
                        "I can help you find digital products and understand how to purchase them on PixelMart.",
                recommendations: [],
                aiFallback,
            });
        }

        // Step 3: Prepare product-search keywords.
        const keywords = getSearchTerms([
            query,
            ...(Array.isArray(intent.keywords) ? intent.keywords : []),
        ]);

        const categories = Array.isArray(intent.categories)
            ? intent.categories
                .filter((item) => typeof item === "string")
                .map((item) => item.toLowerCase().trim())
                .filter(Boolean)
            : [];

        // Step 4: Search approved products in MongoDB.
        const searchConditions = keywords.map((keyword) => {
            const regex = new RegExp(escapeRegex(keyword), "i");

            return {
                $or: [
                    { name: regex },
                    { category: regex },
                    { shortDescription: regex },
                    { description: regex },
                    { tags: regex },
                ],
            };
        });

        const categoryConditions = categories.map((category) => ({
            category: new RegExp(escapeRegex(category), "i"),
        }));

        const conditions = [
            ...searchConditions,
            ...categoryConditions,
        ];

        if (conditions.length === 0) {
            return res.status(200).json({
                success: true,
                responseType: "products",
                recommendations: [],
                aiFallback,
                message: "No matching products were found.",
            });
        }

        const mongoQuery = {
            status: "approved",
            $or: conditions,
        };

        const candidates = await productsCollection
            .find(mongoQuery, {
                projection: PRODUCT_PROJECTION,
            })
            .limit(MAX_CANDIDATES)
            .toArray();

        // Step 5: Apply optional budget preferences.
        const minPrice =
            typeof intent.minPrice === "number" &&
                Number.isFinite(intent.minPrice)
                ? Math.max(0, intent.minPrice)
                : null;

        const maxPrice =
            typeof intent.maxPrice === "number" &&
                Number.isFinite(intent.maxPrice)
                ? Math.max(0, intent.maxPrice)
                : null;

        const budgetFiltered = candidates.filter((product) => {
            const effectivePrice =
                product.discountPrice != null &&
                    product.discountPrice < product.price
                    ? product.discountPrice
                    : product.price;

            if (minPrice !== null && effectivePrice < minPrice) {
                return false;
            }

            if (maxPrice !== null && effectivePrice > maxPrice) {
                return false;
            }

            return true;
        });

        // Step 6: Rank products using marketplace data.
        const recommendations = rankProducts(
            budgetFiltered,
            keywords,
            categories
        );

        return res.status(200).json({
            success: true,
            responseType: "products",
            recommendations,
            aiFallback,
            message: aiFallback
                ? recommendations.length > 0
                    ? "AI is temporarily unavailable. Here are the closest matches based on your keywords."
                    : "AI is temporarily unavailable, and no matching products were found."
                : recommendations.length > 0
                    ? "Products matched to your request."
                    : "No matching products were found.",
        });
    } catch (error) {
        console.error("AI recommendation error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to generate recommendations. Please try again.",
        });
    }
});

export default router;
