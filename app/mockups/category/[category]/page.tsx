import HomePage from "@/components/HomePage";

// /mockups/category/t-shirts | id-cards | lanyards | flags
export default async function Page({ params }: { params: Promise<{ category: string }> }) {
  return <HomePage categorySlug={(await params).category} />;
}