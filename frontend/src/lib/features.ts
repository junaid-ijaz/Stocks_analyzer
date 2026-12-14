/**
 * PSX's terms need a data licence to show its prices and company data on a website. Until we
 * have one this stays off, and every page built on that data shows "Coming soon" instead.
 * Turn it on with NEXT_PUBLIC_MARKET_DATA=true at build time, together with PSX_MARKET_DATA=true
 * for the API.
 */
export const MARKET_DATA = process.env.NEXT_PUBLIC_MARKET_DATA === "true";
