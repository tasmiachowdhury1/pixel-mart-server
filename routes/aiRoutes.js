import express from "express";
import { ObjectId } from "mongodb";
import { getCollections } from "../collections.js";

const router = express.Router();

// Cap the catalog we hand to Gemini so the prompt stays small
const CATALOG_LIMIT = 40;

// Fields we send to the model (never the whole document)
const CATALOG_PROJECTION = {
    name: 1,
    category: 1,
    price: 1,
    discountPrice: 1,
    shortDescription: 1,
    tags: 1,
    totalSales: 1,
    averageRating: 1,
};

/**
 * Defensively extracts a JSON object from model output.
 * Gemini sometimes wraps JSON in markdown fences or adds prose.
 */
const extractJson = (text) => {
    if (!text || typeof text !== "string") {
        return null;
    }

    let cleaned = text.trim();

    // Strip markdown code fences (```json ... ``` or ``` ... ```)
    cleaned = cleaned
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "")
        .trim();

    // First attempt: parse as-is
    try {
        return JSON.parse(cleaned);
    } catch {
        // Fall back to the first {...} block in the text
        const start = cleaned.indexOf("{");
        const end = cleaned.lastIndexOf("}");

        if (start !== -1 && end > start) {
            try {
                return JSON.parse(cleaned.slice(start, end + 1));
            } catch {
                return null;
            }
        }
    }

    return null;
};

// POST /api/ai/recommend — AI-powered product recommendations
router.post("/recommend", async (req, res) => {
    try {
        const query = typeof req.body?.query === "string"
            ? req.body.query.trim()
            : "";

        if (!query) {
            return res.status(400).json({
                success: false,
                message: "Please provide a search query.",
            });
        }

        const apiKey = process.env.GEMINI_API_KEY;

        if (!apiKey) {
            return res.status(503).json({
                success: false,
                message: "AI recommendations are not configured on this server.",
            });
        }

        const { productsCollection } = getCollections();

        // Build a compact catalog of approved products for the model
        const catalog = await productsCollection
            .find({ status: "approved" }, { projection: CATALOG_PROJECTION })
            .sort({ totalSales: -1 })
            .limit(CATALOG_LIMIT)
            .toArray();

        if (catalog.length === 0) {
            return res.status(200).json({
                success: true,
                recommendations: [],
                message: "No products are available to recommend yet.",
            });
        }

        const catalogJson = JSON.stringify(
            catalog.map((product) => ({
                id: String(product._id),
                name: product.name,
                category: product.category,
                price: product.price,
                discountPrice: product.discountPrice ?? null,
                shortDescription: product.shortDescription,
                tags: product.tags || [],
                totalSales: product.totalSales || 0,
                averageRating: product.averageRating || 0,
            }))
        );

        const systemInstruction = [
            "You are a product recommender for PixelMart, a digital product marketplace",
            "for templates, UI kits, graphics, fonts, code snippets and other digital goods.",
            "Based on the user's query, pick the most relevant products from the provided catalog.",
            "Respond with STRICT JSON only — no markdown fences, no commentary — in exactly this shape:",
            '{"recommendations":[{"id":"...","reason":"..."}]}',
            `Each "id" MUST be one of the ids from the provided catalog (never invent ids).`,
            'Each "reason" must be one short sentence tailored to the query.',
            "Return 3 to 5 recommendations, ordered by relevance. If nothing matches, return {\"recommendations\":[]}.",
        ].join(" ");

        let geminiResponse;

        try {
            geminiResponse = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        systemInstruction: {
                            parts: [{ text: systemInstruction }],
                        },
                        contents: [
                            {
                                role: "user",
                                parts: [
                                    {
                                        text: `User query: "${query}"\n\nCatalog:\n${catalogJson}`,
                                    },
                                ],
                            },
                        ],
                        generationConfig: {
                            responseMimeType: "application/json",
                            temperature: 0.4,
                        },
                    }),
                }
            );
        } catch (networkError) {
            console.error("Gemini network error:", networkError.message);

            return res.status(502).json({
                success: false,
                message: "The AI service is unreachable right now. Please try again shortly.",
            });
        }

        if (!geminiResponse.ok) {
            // Never forward the API key or upstream body to the client.
            console.error(
                "Gemini request failed with status:",
                geminiResponse.status
            );

            return res.status(502).json({
                success: false,
                message: "The AI service could not process your request. Please try again shortly.",
            });
        }

        let geminiData;

        try {
            geminiData = await geminiResponse.json();
        } catch {
            return res.status(502).json({
                success: false,
                message: "The AI service returned an unexpected response. Please try again shortly.",
            });
        }

        const modelText = (geminiData?.candidates?.[0]?.content?.parts || [])
            .map((part) => part.text || "")
            .join("");

        const parsed = extractJson(modelText);

        // Fallback: if the model output could not be parsed at all,
        // fall back to the best-selling products in the catalog.
        if (parsed === null) {
            const fallback = catalog.slice(0, 5).map((product) => ({
                ...product,
                id: String(product._id),
                reason: "A popular choice in the PixelMart marketplace.",
            }));

            return res.status(200).json({
                success: true,
                recommendations: fallback,
            });
        }

        const items = Array.isArray(parsed?.recommendations)
            ? parsed.recommendations
            : [];

        // Keep only recommendations whose id exists in the catalog we sent
        const catalogIds = new Set(catalog.map((p) => String(p._id)));

        const matchedIds = items
            .map((item) => String(item?.id || ""))
            .filter((id) => catalogIds.has(id));

        if (matchedIds.length === 0) {
            return res.status(200).json({
                success: true,
                recommendations: [],
            });
        }

        // Resolve full product documents for the matching ids
        const objectIds = matchedIds
            .filter((id) => ObjectId.isValid(id))
            .map((id) => new ObjectId(id));

        const products = await productsCollection
            .find({
                _id: { $in: objectIds },
                status: "approved",
            })
            .toArray();

        const reasonById = new Map(
            items.map((item) => [String(item?.id || ""), String(item?.reason || "")])
        );

        // Preserve the order the model returned
        const recommendations = matchedIds
            .map((id) => products.find((p) => String(p._id) === id))
            .filter(Boolean)
            .map((product) => ({
                ...product,
                id: String(product._id),
                reason: reasonById.get(String(product._id)) || "",
            }));

        return res.status(200).json({
            success: true,
            recommendations,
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
