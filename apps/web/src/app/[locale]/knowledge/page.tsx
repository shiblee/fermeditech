import { blogListRoute } from "@/components/blog/routes";
const r = blogListRoute("knowledge");
export const generateMetadata = r.generateMetadata;
export default r.Page;
