import { DEFAULT_DATA, Release } from "./release";

const base = (process.env.MANDATORN_DATA || DEFAULT_DATA).replace(/\/$/, "");
export const riksdag = new Release(base);
export const eu = new Release(`${base}/eu2029`);
