import { blogArticleRoute } from "@/components/blog/routes";
const r = blogArticleRoute("kennisbank");
export const generateMetadata = r.generateMetadata;
export default r.Page;
