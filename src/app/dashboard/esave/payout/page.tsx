import PayoutDashboard from "@/components/PayoutDashboard";

export const metadata = {
  title: "Payout Approvals — E-Save",
};

export default function ESavePayoutPage() {
  return (
    <div className="p-4 md:p-6 w-full mx-auto">
      <PayoutDashboard />
    </div>
  );
}
