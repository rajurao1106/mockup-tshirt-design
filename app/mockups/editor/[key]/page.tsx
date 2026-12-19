import HomePage from "@/components/HomePage";

// /mockups/editor/<product-key>, jaise tshirt-round-neck, idcard, lanyard, flex-rectangle
export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  return <HomePage itemKey={(await params).key} />;
}