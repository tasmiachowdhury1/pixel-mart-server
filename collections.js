
import { getDB } from "./config.js";

const getCollections = () => {
    const db = getDB();

    return {
        usersCollection: db.collection("user"),
        productsCollection: db.collection("products"),
        categoriesCollection: db.collection("categories"),
        ordersCollection: db.collection("orders"),
        paymentsCollection: db.collection("payments"),
        reviewsCollection: db.collection("reviews"),
    };
};

export {
    getCollections,
};
