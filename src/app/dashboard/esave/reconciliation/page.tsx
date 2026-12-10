import ReconciliationDashboard from "@/components/ReconciliationDashboard";

export const metadata = {
  title: "Reconciliation Cases — E-Save",
};

export default function ESaveReconciliationPage() {
  return (
    <div className="p-4 md:p-6 w-full mx-auto">
      <ReconciliationDashboard />
    </div>
  );
}
