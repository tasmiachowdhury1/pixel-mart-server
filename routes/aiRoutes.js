
import express from "express";
import { getCollections } from "../collections.js";

const router = express.Router();

const GEMINI_TIMEOUT = 10000;

// Free-tier quota is tracked per model (e.g. gemini-3.8-flash allows only
// 20 generateContent requests per day). When the preferred model is
// exhausted (429) or retired (404), rotate through the chain instead of
// dropping straight to the local ranking fallback. The index of the model
// that last succeeded becomes the new starting point.
const GEMINI_MODELS = [
    "gemini-3.8-flash",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
];
let preferredModel = 0;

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

const STOP_WORDS = new Set([
    "the", "a", "an", "is", "are", "am", "i", "me", "my",
    "we", "our", "you", "your", "it", "this", "that",
    "what", "which", "who", "where", "when", "why", "how",
    "do", "does", "did", "can", "could", "would", "should",
    "have", "has", "had", "be", "been", "being",
    "to", "for", "of", "in", "on", "at", "with", "from",
    "and", "or", "but", "as", "by",
    "show", "find", "give", "get", "me", "please",
    "some", "any", "many", "much", "more",
    "product", "products", "under", "below", "above",
    "over", "less", "than", "between", "up", "within",
    "budget", "dollar", "dollars", "usd",
    "need", "want", "looking", "search", "recommend",
    "recommendation", "recommendations",
    "buy", "buying", "purchase", "purchasing",
]);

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

/**
 * Calls the Gemini API with automatic model rotation.
 * Returns the concatenated candidate text on success, or null when every
 * model in the chain failed (quota exhausted, retired, or network error).
 */
const callGeminiText = async (apiKey, prompt) => {
    for (let attempt = 0; attempt < GEMINI_MODELS.length; attempt++) {
        const modelIndex =
            (preferredModel + attempt) % GEMINI_MODELS.length;
        const model = GEMINI_MODELS[modelIndex];

        try {
            const response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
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

            if (response.ok) {
                // Remember the model that worked for the next request.
                preferredModel = modelIndex;

                const data = await response.json();

                return (
                    data?.candidates?.[0]?.content?.parts || []
                )
                    .map((part) => part.text || "")
                    .join("");
            }

            const details = await response.text();

            console.error(`Gemini ${model} error:`, {
                status: response.status,
                details: details.slice(0, 300),
            });

            // 429 (quota) and 404 (retired) are model-specific — try the
            // next model. Other errors are likely request-wide.
            if (
                response.status !== 429 &&
                response.status !== 404 &&
                response.status < 500
            ) {
                return null;
            }
        } catch (error) {
            console.error(
                `Gemini ${model} connection error:`,
                error?.message || error
            );
        }
    }

    return null;
};

// Extract useful product keywords without ordinary question words.
const getSearchTerms = (values) => {
    const terms = values
        .flatMap((value) =>
            typeof value === "string"
                ? value.toLowerCase().split(/\s+/)
                : []
        )
        .map((word) => word.replace(/[^a-z0-9-]/g, ""))
        .filter(
            (word) =>
                word.length > 2 &&
                !STOP_WORDS.has(word) &&
                !/^\d+$/.test(word)
        );

    return [...new Set(terms)];
};

// Extract explicit price limits directly from the user's query.
const extractPriceRange = (query) => {
    const text = query.toLowerCase();

    let minPrice = null;
    let maxPrice = null;

    // Example: between $10 and $30.
    const betweenMatch = text.match(
        /between\s+\$?(\d+(?:\.\d{1,2})?)\s+(?:and|to|-)\s+\$?(\d+(?:\.\d{1,2})?)/
    );

    if (betweenMatch) {
        minPrice = Number(betweenMatch[1]);
        maxPrice = Number(betweenMatch[2]);

        return { minPrice, maxPrice };
    }

    // Example: under $20, below $20, less than $20, up to $20.
    const maximumMatch = text.match(
        /(?:under|below|less than|up to|maximum|max)\s+\$?(\d+(?:\.\d{1,2})?)/
    );

    if (maximumMatch) {
        maxPrice = Number(maximumMatch[1]);
    }

    // Example: over $20, above $20, more than $20.
    const minimumMatch = text.match(
        /(?:over|above|more than|at least|minimum|min)\s+\$?(\d+(?:\.\d{1,2})?)/
    );

    if (minimumMatch) {
        minPrice = Number(minimumMatch[1]);
    }

    // Example: I have a $50 budget.
    if (
        minPrice === null &&
        maxPrice === null &&
        /\b(budget|afford|spend|have)\b/.test(text)
    ) {
        const budgetMatch = text.match(
            /(?:budget|afford|spend|have)[^0-9]{0,25}\$?(\d+(?:\.\d{1,2})?)/
        );

        if (budgetMatch) {
            maxPrice = Number(budgetMatch[1]);
        }
    }

    return { minPrice, maxPrice };
};

// Basic marketplace help responses that work without Gemini.
const getFallbackHelpAnswer = (query) => {
    const text = query.toLowerCase();

    // Becoming a seller.
    if (
        /\b(become|apply|application|register|start|join)\b/.test(text) &&
        /\b(seller|sellers|creator|creators|vendor|vendors)\b/.test(text)
    ) {
        return "To become a seller on PixelMart, visit the Become a Seller page and submit your seller application. Once an admin reviews and approves your application, you can start uploading and selling your digital products.";
    }

    // Login instructions.
    if (
        /\b(login|log in|sign in|signin|sign-in)\b/.test(text)
    ) {
        return "To log in to PixelMart, click the Login button in the navbar. Enter your registered email address and password, then click Sign In. You can also use Continue with Google to sign in with your Google account.";
    }

    // Registration instructions.
    if (
        /\b(register|registration|sign up|signup|sign-up|create account|new account)\b/.test(text)
    ) {
        return "To create a PixelMart account, click Register in the navbar. Enter your name, email address, and password, then submit the registration form. Once your account is created, you can log in and explore PixelMart.";
    }

    // Buying instructions.
    if (
        /\b(how do i|how can i|how to|where can i|what is the process)\b/.test(text) &&
        /\b(buy|purchase|checkout|order|payment|pay)\b/.test(text)
    ) {
        return "To buy a product on PixelMart, browse the Explore Products page and open the product you want. Review its details and price, then follow the purchase or checkout option. Complete the payment process. After a successful purchase, check your account's purchases or orders area to access your product.";
    }

    // Downloading instructions.
    if (
        /\b(how do i|how can i|how to|where can i)\b/.test(text) &&
        /\b(download|access)\b/.test(text)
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

const getEffectivePrice = (product) => {
    const price = Number(product.price);

    if (!Number.isFinite(price)) {
        return Infinity;
    }

    const discountPrice = Number(product.discountPrice);

    if (
        product.discountPrice != null &&
        Number.isFinite(discountPrice) &&
        discountPrice < price
    ) {
        return discountPrice;
    }

    return price;
};

const rankProducts = (products, keywords, categories) => {
    const hasSearchTerms =
        keywords.length > 0 || categories.length > 0;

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

            score += Math.min(
                Number(product.totalSales) || 0,
                100
            ) * 0.02;

            score += (Number(product.averageRating) || 0) * 0.5;

            const reason = matchedTerms.length > 0
                ? `Matches your request through ${matchedTerms
                    .slice(0, 3)
                    .join(", ")}.`
                : hasSearchTerms
                    ? "Recommended based on its category and popularity."
                    : "Recommended based on your budget, rating, and popularity.";

            return {
                ...product,
                id: String(product._id),
                score,
                reason,
            };
        })
        .filter((product) =>
            hasSearchTerms ? product.score > 0 : true
        )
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

Budget questions are ALWAYS product_search.
Examples:
- Show me products under $20.
- I have a $50 budget. What can I buy?
- Find templates between $10 and $30.

2. "marketplace_help"
Use this when the user asks how to use PixelMart,
including:
- How to log in or sign in.
- How to register or create an account.
- How to become a seller or apply as a seller.
- How to buy products or make payments.
- How to download products or access purchases.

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
- Extract minimum and maximum prices when clearly mentioned.
- For marketplace_help, provide a short, helpful answer.
- Do not recommend products for marketplace_help.
- Do not invent product information or unsupported website features.
- For unrelated questions, politely explain that you can help
  with finding and purchasing digital products on PixelMart.
- Prices must be numbers or null.
- The answer field should be empty for product_search.

User request: ${JSON.stringify(query)}
`;

            const modelText = await callGeminiText(apiKey, prompt);

            if (modelText === null) {
                aiFallback = true;
            } else {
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
        } else {
            console.warn(
                "GEMINI_API_KEY is missing. Using fallback responses."
            );

            aiFallback = true;
        }

        // Step 2: Handle marketplace help questions.
        const fallbackHelpAnswer = getFallbackHelpAnswer(query);

        const helpAnswer =
            fallbackHelpAnswer ||
            (
                intent.intentType === "marketplace_help" &&
                    typeof intent.answer === "string" &&
                    intent.answer.trim()
                    ? intent.answer.trim()
                    : null
            );

        if (helpAnswer) {
            return res.status(200).json({
                success: true,
                responseType: "help",
                answer: helpAnswer,
                recommendations: [],
                aiFallback,
            });
        }

        // Step 3: Extract explicit budget information.
        // The user's actual budget takes priority over Gemini's interpretation.
        const explicitPriceRange = extractPriceRange(query);

        const minPrice =
            explicitPriceRange.minPrice ??
            (
                typeof intent.minPrice === "number" &&
                    Number.isFinite(intent.minPrice)
                    ? Math.max(0, intent.minPrice)
                    : null
            );

        const maxPrice =
            explicitPriceRange.maxPrice ??
            (
                typeof intent.maxPrice === "number" &&
                    Number.isFinite(intent.maxPrice)
                    ? Math.max(0, intent.maxPrice)
                    : null
            );

        // Step 4: Prepare product-search keywords.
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

        // Step 5: Search approved products in MongoDB.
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

        // If the user only specifies a budget, search all approved products.
        const mongoQuery = {
            status: "approved",
            ...(conditions.length > 0
                ? { $or: conditions }
                : {}),
        };

        const candidates = await productsCollection
            .find(mongoQuery, {
                projection: PRODUCT_PROJECTION,
            })
            .limit(MAX_CANDIDATES)
            .toArray();

        // Step 6: Apply budget filters using the effective product price.
        const budgetFiltered = candidates.filter((product) => {
            const effectivePrice = getEffectivePrice(product);

            if (!Number.isFinite(effectivePrice)) {
                return false;
            }

            if (minPrice !== null && effectivePrice < minPrice) {
                return false;
            }

            if (maxPrice !== null && effectivePrice > maxPrice) {
                return false;
            }

            return true;
        });

        // Step 7: Rank products using marketplace data.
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
                    ? "AI is temporarily unavailable. Here are the closest matches based on your search and marketplace data."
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
