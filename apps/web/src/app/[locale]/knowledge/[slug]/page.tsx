import { blogArticleRoute } from "@/components/blog/routes";
const r = blogArticleRoute("knowledge");
export const generateMetadata = r.generateMetadata;
export default r.Page;
