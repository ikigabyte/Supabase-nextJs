// import { ButtonOrganizer } from "@/components/button-organizer";
import { OrderOrganizer } from "@/components/order-organizer";
import { Separator } from "@/components/ui/separator";
import { getServerClient } from "@/utils/supabase/server";
import { redirect } from "next/navigation";

export default async function ToShipPage() {
  const supabase = await getServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    console.log("User not found, redirecting to login");
    return redirect("/database/login");
  }

  // Fetch orders
  // const { data: orders } = await supabase.from("orders").select().order("due_date", { ascending: false });

  // Extract unique categories from orders

  // Handle category click
  // const handleCategoryClick = (category: string) => {
  //   console.log(`Category clicked: ${category}`);
  // };
  return (
    <section className="mx-auto mb-40 w-full px-3 pt-4 sm:w-[98%] sm:px-1 sm:pt-6 lg:pt-10">
      <OrderOrganizer orderType="ship" defaultPage="regular" />
    </section>
  );
}
