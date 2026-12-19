import OrdersDashboard from "@/components/OrdersDashboard";

export const metadata = { title: "ID card orders", robots: { index: false, follow: false } };

export default function OrdersPage() {
  return <OrdersDashboard />;
}