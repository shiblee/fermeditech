import { blogListRoute } from "@/components/blog/routes";
const r = blogListRoute("kennisbank");
export const generateMetadata = r.generateMetadata;
export default r.Page;
