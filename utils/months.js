
/**
 * last12MonthKeys()
 *
 * Returns the last 12 month buckets (oldest first, current month last)
 * as "YYYY-MM" strings. Computed in UTC so the buckets line up exactly
 * with MongoDB's $dateToString (which formats in UTC by default).
 */
const last12MonthKeys = () => {
    const keys = [];
    const now = new Date();

    for (let offset = 11; offset >= 0; offset--) {
        // Date.UTC handles negative months by rolling into the previous year.
        const date = new Date(
            Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1)
        );

        const year = date.getUTCFullYear();
        const month = String(date.getUTCMonth() + 1).padStart(2, "0");

        keys.push(`${year}-${month}`);
    }

    return keys;
};

export { last12MonthKeys };
