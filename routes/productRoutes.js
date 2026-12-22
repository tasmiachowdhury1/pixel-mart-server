
import express from "express";
import { ObjectId } from "mongodb";
import { getCollections } from "../collections.js";

const router = express.Router();

// Get approved products with search, filters, sorting and pagination
router.get("/", async (req, res) => {
    try {
        const { productsCollection } = getCollections();

        const {
            search,
            category,
            minPrice,
            maxPrice,
            rating,
            minRating,
            fileType,
            sort = "newest",
            page = 1,
            limit = 23,
        } = req.query;

        // Pagination validation
        const currentPage = Math.max(1, Number(page) || 1);
        const pageSize = Math.min(50, Math.max(1, Number(limit) || 12));
        const skip = (currentPage - 1) * pageSize;

        // Only approved products are publicly visible
        const filter = {
            status: "approved",
        };

        // Search by product name, description or tags
        if (search) {
            const keyword = String(search).trim();

            if (keyword) {
                const searchRegex = new RegExp(
                    keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                    "i"
                );

                filter.$or = [
                    { name: searchRegex },
                    { description: searchRegex },
                    { shortDescription: searchRegex },
                    { tags: searchRegex },
                ];
            }
        }

        // Filter by category
        if (category) {
            filter.category = String(category);
        }

        // Filter by price range
        if (
            (minPrice !== undefined && minPrice !== "") ||
            (maxPrice !== undefined && maxPrice !== "")
        ) {
            filter.price = {};

            if (minPrice !== undefined && minPrice !== "" && Number.isFinite(Number(minPrice))) {
                filter.price.$gte = Number(minPrice);
            }

            if (maxPrice !== undefined && maxPrice !== "" && Number.isFinite(Number(maxPrice))) {
                filter.price.$lte = Number(maxPrice);
            }
        }

        // Filter by minimum rating (minRating and rating are aliases)
        const minRatingValue =
            minRating !== undefined && minRating !== ""
                ? Number(minRating)
                : rating !== undefined && rating !== ""
                    ? Number(rating)
                    : NaN;

        if (Number.isFinite(minRatingValue)) {
            filter.averageRating = {
                $gte: minRatingValue,
            };
        }

        // Filter by file type
        if (fileType) {
            filter.fileType = String(fileType);
        }

        // Sorting options (aliases kept for backward compatibility
        // with existing client query params)
        const sortOptions = {
            "price-asc": { price: 1 },
            "price-low": { price: 1 },
            "price-desc": { price: -1 },
            "price-high": { price: -1 },
            newest: { createdAt: -1 },
            bestSelling: { totalSales: -1 },
            "best-selling": { totalSales: -1 },
            rating: { averageRating: -1 },
        };

        const sortBy = sortOptions[sort] || sortOptions.newest;

        // Fetch products and total count
        const [products, totalProducts] = await Promise.all([
            productsCollection
                .find(filter)
                .sort(sortBy)
                .skip(skip)
                .limit(pageSize)
                .toArray(),

            productsCollection.countDocuments(filter),
        ]);

        const totalPages = Math.ceil(totalProducts / pageSize);

        res.status(200).json({
            success: true,
            products,
            total: totalProducts,
            page: currentPage,
            totalPages,
            pageSize,
            pagination: {
                totalProducts,
                currentPage,
                totalPages,
                pageSize,
            },
        });
    } catch (error) {
        console.error("Failed to fetch products:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch products",
        });
    }
});

// Get a single approved product by ID
router.get("/:id", async (req, res) => {
    try {
        const { productsCollection } = getCollections();
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
            });
        }

        const product = await productsCollection.findOne({
            _id: new ObjectId(id),
            status: "approved",
        });

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found",
            });
        }

        res.status(200).json({
            success: true,
            product,
        });
    } catch (error) {
        console.error("Failed to fetch product:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch product",
        });
    }
});

export default router;
