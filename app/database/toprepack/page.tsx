// import { ButtonOrganizer } from "@/components/button-organizer";
import { OrderOrganizer } from "@/components/order-organizer";
// import { Separator } from "@/components/ui/separator";
// import { getBrowserClient } from "@/utils/supabase/client";
import { getServerClient } from "@/utils/supabase/server";

// import { OrderTypes } from "@/utils/orderTypes";
// import { redirect } from "next/navigation";

export default async function ToPrintPage() {
  const supabase = await getServerClient();
  // console.log("Supabase client initialized:", supabase);
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  // console.log("Fetched user:", user, "Error:", error);
  // if (!user) {
  //   // redirect("/database/login");
  // }
  // console.log("Fetched user:", user, "Error:", error);
  // console.log("Fetched user:", user, "Error:", error);
  // console.log(supabase);
  // console.log("user", user);
  // Fetch orders
  // const { data: orders } = await supabase.from("orders").select().order("due_date", { ascending: false });

  // Extract unique categories from orders

  // Handle category click
  // const handleCategoryClick = (category: string) => {
  //   console.log(`Category clicked: ${category}`);
  // };
  return (
    <section className="mx-auto mb-40 w-full px-3 pt-4 sm:w-[98%] sm:px-1 sm:pt-6 lg:pt-10">
      <OrderOrganizer orderType="prepack" defaultPage="regular" />
    </section>
  );
}
