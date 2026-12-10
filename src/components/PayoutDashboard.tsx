"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Loader2,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Search,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  Eye,
  ShieldCheck,
  AlertTriangle,
  Building2,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { esaveFetch, extractESaveError } from "@/lib/esaveApi";

export type PayoutStatus =
  | "INITIATED"
  | "PARTNER_PROCESSING"
  | "PENDING_ADMIN_APPROVAL"
  | "PARTNER_FAILED"
  | "ADMIN_APPROVED"
  | "ADMIN_REJECTED"
  | "PAYSTACK_PROCESSING"
  | "PAYSTACK_FAILED"
  | "SUCCESS"
  | "REFUNDED";

export interface AdminPayoutDto {
  id: string;
  amount: number;
  status: PayoutStatus;
  settlementBank: {
    id: string;
    bankName: string;
    bankCode: string;
    accountNumber: string;
    accountName: string;
  } | null;
  partnerReference: string | null;
  paystackReference: string | null;
  adminNote: string | null;
  processedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  user: {
    id: string;
    fullName: string;
    phone: string;
  } | null;
  initiatingAccount: {
    accountNumber: string;
    accountName: string;
  } | null;
}

interface PageDto<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  hasNext: boolean;
}

const STATUS_BADGE_MAP: Record<string, string> = {
  PENDING_ADMIN_APPROVAL: "bg-amber-50 text-amber-700 border-amber-200",
  ADMIN_APPROVED: "bg-blue-50 text-blue-700 border-blue-200",
  PAYSTACK_PROCESSING: "bg-blue-50 text-blue-700 border-blue-200",
  PARTNER_PROCESSING: "bg-blue-50 text-blue-700 border-blue-200",
  SUCCESS: "bg-emerald-50 text-emerald-700 border-emerald-200",
  ADMIN_REJECTED: "bg-red-50 text-red-700 border-red-200",
  PARTNER_FAILED: "bg-red-50 text-red-700 border-red-200",
  PAYSTACK_FAILED: "bg-red-50 text-red-700 border-red-200",
  REFUNDED: "bg-purple-50 text-purple-700 border-purple-200",
  INITIATED: "bg-gray-100 text-gray-600 border-gray-200",
};

function formatCurrency(amount: number) {
  return `₦${Number(amount || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(dateString: string | null | undefined) {
  if (!dateString) return "-";
  return new Date(dateString).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatStatus(status: string) {
  return status.replace(/_/g, " ");
}

export default function PayoutDashboard() {
  const [payouts, setPayouts] = useState<AdminPayoutDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [bannerMsg, setBannerMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Pagination & Sorting
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [hasNext, setHasNext] = useState(false);
  const [total, setTotal] = useState(0);
  const [sortBy, setSortBy] = useState<"createdAt" | "amount">("createdAt");
  const [sortDir, setSortDir] = useState<"ASC" | "DESC">("ASC");

  // Client-side quick filter on current page
  const [searchQuery, setSearchQuery] = useState("");

  // Inspect Modal
  const [inspectedPayout, setInspectedPayout] = useState<AdminPayoutDto | null>(null);

  // Approve / Reject Modal
  const [actionModal, setActionModal] = useState<{
    mode: "approve" | "reject";
    payout: AdminPayoutDto;
  } | null>(null);
  const [actionNote, setActionNote] = useState("");
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [actionError, setActionError] = useState("");

  // Verify Reference Modal
  const [isVerifyOpen, setIsVerifyOpen] = useState(false);
  const [verifyRef, setVerifyRef] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState("");
  const [verifiedPayout, setVerifiedPayout] = useState<AdminPayoutDto | null>(null);

  const fetchPayouts = useCallback(
    async (currentPage: number) => {
      setIsLoading(true);
      setErrorMsg("");
      try {
        const queryParams = new URLSearchParams({
          page: String(currentPage),
          pageSize: String(pageSize),
          sortBy,
          sortDir,
        });

        const res = await esaveFetch(`/v1/admin/payouts?${queryParams.toString()}`);
        if (res.status === 401) return;

        const responseJson = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            res.status === 403
              ? "Access denied: you do not have the Payout admin scope."
              : extractESaveError(responseJson, "Failed to fetch pending payouts")
          );
        }

        const payload: PageDto<AdminPayoutDto> = responseJson.data;
        setPayouts(payload?.data || []);
        setHasNext(Boolean(payload?.hasNext));
        setTotal(payload?.total || 0);
      } catch (err: any) {
        setErrorMsg(err.message || "Failed to fetch pending payouts");
      } finally {
        setIsLoading(false);
      }
    },
    [sortBy, sortDir]
  );

  useEffect(() => {
    fetchPayouts(page);
  }, [page, fetchPayouts]);

  const openActionModal = (mode: "approve" | "reject", payout: AdminPayoutDto) => {
    setActionModal({ mode, payout });
    setActionNote("");
    setActionError("");
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;

    setIsSubmittingAction(true);
    setActionError("");

    try {
      const { mode, payout } = actionModal;
      const body = actionNote.trim() ? { note: actionNote.trim() } : {};
      const res = await esaveFetch(`/v1/admin/payouts/${payout.id}/${mode}`, {
        method: "POST",
        body: JSON.stringify(body),
      });

      if (res.status === 401) return;

      const responseJson = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          res.status === 403
            ? "Access denied: you do not have the Payout admin scope."
            : extractESaveError(responseJson, `Failed to ${mode} payout`)
        );
      }

      setActionModal(null);
      setActionNote("");
      setBannerMsg({
        type: "success",
        text:
          mode === "approve"
            ? `Payout #${payout.id} (${formatCurrency(payout.amount)}) approved and queued for transfer.`
            : `Payout #${payout.id} (${formatCurrency(payout.amount)}) rejected and reversal initiated.`,
      });
      fetchPayouts(page);
    } catch (err: any) {
      setActionError(err.message || "Action failed");
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleVerifyReference = async (e: React.FormEvent) => {
    e.preventDefault();
    const ref = verifyRef.trim();
    if (!ref) return;

    setIsVerifying(true);
    setVerifyError("");
    setVerifiedPayout(null);

    try {
      const res = await esaveFetch(`/v1/admin/payouts/verify/${encodeURIComponent(ref)}`);
      if (res.status === 401) return;

      const responseJson = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          res.status === 403
            ? "Access denied: you do not have the Payout admin scope."
            : extractESaveError(responseJson, "Could not verify payout reference")
        );
      }

      setVerifiedPayout(responseJson.data || responseJson);
      fetchPayouts(page);
    } catch (err: any) {
      setVerifyError(err.message || "Verification failed");
    } finally {
      setIsVerifying(false);
    }
  };

  const filteredPayouts = payouts.filter((p) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      p.id.toLowerCase().includes(q) ||
      (p.user?.fullName || "").toLowerCase().includes(q) ||
      (p.user?.phone || "").toLowerCase().includes(q) ||
      (p.settlementBank?.bankName || "").toLowerCase().includes(q) ||
      (p.settlementBank?.accountNumber || "").toLowerCase().includes(q) ||
      (p.settlementBank?.accountName || "").toLowerCase().includes(q) ||
      (p.partnerReference || "").toLowerCase().includes(q) ||
      (p.paystackReference || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Payout Approvals</h2>
          <p className="text-sm text-gray-500 mt-1">
            Review, approve, reject, and verify customer withdrawal payouts.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            onClick={() => {
              setIsVerifyOpen(true);
              setVerifyRef("");
              setVerifyError("");
              setVerifiedPayout(null);
            }}
            variant="outline"
            className="flex items-center gap-2 border-gray-200"
          >
            <ShieldCheck className="w-4 h-4 text-primary" /> Verify Reference
          </Button>
          <Button
            onClick={() => fetchPayouts(page)}
            variant="outline"
            className="flex items-center gap-2 border-gray-200"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      {bannerMsg && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between text-sm ${
            bannerMsg.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          <div className="flex items-center gap-2">
            {bannerMsg.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{bannerMsg.text}</span>
          </div>
          <button
            onClick={() => setBannerMsg(null)}
            className="text-xs font-semibold hover:underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Content Card */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b border-gray-100 flex flex-col lg:flex-row gap-4 items-start lg:items-center justify-between bg-gray-50/50">
          <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                placeholder="Filter customer, bank, account, ref..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 bg-white border-gray-200 focus-visible:ring-primary/20"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as "createdAt" | "amount");
                setPage(1);
              }}
              className="h-10 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
            >
              <option value="createdAt">Sort by Date</option>
              <option value="amount">Sort by Amount</option>
            </select>

            <select
              value={sortDir}
              onChange={(e) => {
                setSortDir(e.target.value as "ASC" | "DESC");
                setPage(1);
              }}
              className="h-10 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
            >
              <option value="ASC">Oldest / Lowest First</option>
              <option value="DESC">Newest / Highest First</option>
            </select>
          </div>

          <div className="text-sm text-gray-500 font-medium bg-white px-3 py-1.5 rounded-md border border-gray-200 shrink-0">
            Pending Approvals: {total}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto min-h-[380px]">
          {isLoading ? (
            <div className="p-12 flex flex-col items-center justify-center text-gray-400">
              <Loader2 className="w-8 h-8 animate-spin text-primary/60 mb-4" />
              <p>Loading pending payouts...</p>
            </div>
          ) : errorMsg ? (
            <div className="p-12 text-center text-red-500">
              <p>{errorMsg}</p>
              <Button onClick={() => fetchPayouts(page)} variant="outline" className="mt-4">
                Retry
              </Button>
            </div>
          ) : filteredPayouts.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <DollarSign className="w-12 h-12 text-gray-200 mb-3 mx-auto" />
              <p>
                {payouts.length === 0
                  ? "No payouts are currently awaiting admin approval."
                  : "No payouts match your filter."}
              </p>
              {searchQuery && (
                <Button onClick={() => setSearchQuery("")} variant="link" className="mt-2">
                  Clear filter
                </Button>
              )}
            </div>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-gray-500 uppercase bg-gray-50/80 border-b border-gray-100">
                <tr>
                  <th className="px-6 py-4 font-semibold">Requested</th>
                  <th className="px-6 py-4 font-semibold">Customer</th>
                  <th className="px-6 py-4 font-semibold">Amount</th>
                  <th className="px-6 py-4 font-semibold">Source Account</th>
                  <th className="px-6 py-4 font-semibold">Destination Bank</th>
                  <th className="px-6 py-4 font-semibold">Status</th>
                  <th className="px-6 py-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredPayouts.map((payout) => (
                  <tr key={payout.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-gray-700 font-medium">{formatDate(payout.createdAt)}</div>
                      <div className="text-xs font-mono text-gray-400">ID #{payout.id}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-semibold text-gray-900">
                        {payout.user?.fullName || "Unknown Customer"}
                      </div>
                      <div className="text-xs font-mono text-gray-500">
                        {payout.user?.phone || "-"}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="font-bold text-gray-900">
                        {formatCurrency(payout.amount)}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      {payout.initiatingAccount ? (
                        <div>
                          <div className="font-mono text-xs font-semibold text-gray-800">
                            {payout.initiatingAccount.accountNumber}
                          </div>
                          <div className="text-xs text-gray-500 truncate max-w-[180px]">
                            {payout.initiatingAccount.accountName}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">-</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      {payout.settlementBank ? (
                        <div>
                          <div className="font-medium text-gray-900">
                            {payout.settlementBank.bankName}
                          </div>
                          <div className="text-xs font-mono text-gray-500">
                            {payout.settlementBank.accountNumber} · {payout.settlementBank.accountName}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">-</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${
                          STATUS_BADGE_MAP[payout.status] ||
                          "bg-gray-100 text-gray-600 border-gray-200"
                        }`}
                      >
                        {formatStatus(payout.status)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setInspectedPayout(payout)}
                          className="text-gray-600 hover:text-gray-900"
                          title="Inspect Details"
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => openActionModal("approve", payout)}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white h-8 px-3 text-xs"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openActionModal("reject", payout)}
                          className="border-red-200 text-red-600 hover:bg-red-50 h-8 px-3 text-xs"
                        >
                          <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Footer */}
        {!isLoading && payouts.length > 0 && (page > 1 || hasNext) && (
          <div className="p-4 border-t border-gray-100 flex items-center justify-between bg-gray-50/50">
            <div className="text-sm text-gray-500">
              Showing page <span className="font-bold text-gray-900">{page}</span>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="w-4 h-4 mr-1" /> Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!hasNext}
                onClick={() => setPage((p) => p + 1)}
              >
                Next <ChevronRight className="w-4 h-4 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Inspect Payout Modal */}
      {inspectedPayout && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-gray-100 flex items-start justify-between bg-gray-50/50">
              <div>
                <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  Payout Details
                  <span className="text-xs font-mono text-gray-500 bg-gray-200/60 px-2 py-0.5 rounded">
                    #{inspectedPayout.id}
                  </span>
                </h3>
                <p className="text-xs text-gray-500 mt-1">
                  Requested {formatDate(inspectedPayout.createdAt)}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setInspectedPayout(null)}
                className="rounded-full"
              >
                <XCircle className="w-5 h-5 text-gray-500" />
              </Button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="block text-xs font-bold text-gray-400 uppercase mb-1">Amount</span>
                  <span className="text-lg font-bold text-gray-900">
                    {formatCurrency(inspectedPayout.amount)}
                  </span>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="block text-xs font-bold text-gray-400 uppercase mb-1">Status</span>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                      STATUS_BADGE_MAP[inspectedPayout.status] ||
                      "bg-gray-100 text-gray-600 border-gray-200"
                    }`}
                  >
                    {formatStatus(inspectedPayout.status)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-white rounded-lg border border-gray-200 space-y-1">
                  <span className="text-xs font-bold text-gray-400 uppercase">Customer & Source</span>
                  <p className="text-sm font-semibold text-gray-900">
                    {inspectedPayout.user?.fullName || "-"}
                  </p>
                  <p className="text-xs font-mono text-gray-500">
                    Phone: {inspectedPayout.user?.phone || "-"}
                  </p>
                  <p className="text-xs font-mono text-gray-500">
                    Source Acct: {inspectedPayout.initiatingAccount?.accountNumber || "-"}
                  </p>
                </div>

                <div className="p-4 bg-white rounded-lg border border-gray-200 space-y-1">
                  <span className="text-xs font-bold text-gray-400 uppercase flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5" /> Destination Bank
                  </span>
                  <p className="text-sm font-semibold text-gray-900">
                    {inspectedPayout.settlementBank?.bankName || "-"}
                  </p>
                  <p className="text-xs font-mono text-gray-500">
                    {inspectedPayout.settlementBank?.accountNumber || "-"} (Code:{" "}
                    {inspectedPayout.settlementBank?.bankCode || "-"})
                  </p>
                  <p className="text-xs text-gray-600">
                    {inspectedPayout.settlementBank?.accountName || "-"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="block font-bold text-gray-400 uppercase mb-1">
                    Partner Reference
                  </span>
                  <span className="font-mono text-gray-800 break-all">
                    {inspectedPayout.partnerReference || "-"}
                  </span>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="block font-bold text-gray-400 uppercase mb-1">
                    Paystack Reference
                  </span>
                  <span className="font-mono text-gray-800 break-all">
                    {inspectedPayout.paystackReference || "-"}
                  </span>
                </div>
              </div>

              {inspectedPayout.adminNote && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
                  <span className="block text-xs font-bold uppercase text-amber-700 mb-1">
                    Admin Note
                  </span>
                  {inspectedPayout.adminNote}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-gray-100 bg-gray-50 flex justify-between items-center">
              <Button variant="outline" onClick={() => setInspectedPayout(null)}>
                Close
              </Button>
              {inspectedPayout.status === "PENDING_ADMIN_APPROVAL" && (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="border-red-200 text-red-600 hover:bg-red-50"
                    onClick={() => {
                      const target = inspectedPayout;
                      setInspectedPayout(null);
                      openActionModal("reject", target);
                    }}
                  >
                    <XCircle className="w-4 h-4 mr-1.5" /> Reject
                  </Button>
                  <Button
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => {
                      const target = inspectedPayout;
                      setInspectedPayout(null);
                      openActionModal("approve", target);
                    }}
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1.5" /> Approve
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Approve / Reject Confirmation Modal */}
      {actionModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div
              className={`p-6 border-b border-gray-100 ${
                actionModal.mode === "approve" ? "bg-emerald-50/60" : "bg-red-50/60"
              }`}
            >
              <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                {actionModal.mode === "approve" ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" /> Approve Payout
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-red-600" /> Reject Payout
                  </>
                )}
              </h3>
              <p className="text-sm text-gray-600 mt-1">
                {actionModal.mode === "approve"
                  ? "This will initiate the Paystack bank transfer immediately."
                  : "This will reject the payout and trigger a reversal to the customer's account."}
              </p>
            </div>

            <form onSubmit={handleConfirmAction} className="p-6 space-y-4">
              {actionError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-600 text-sm rounded-md">
                  {actionError}
                </div>
              )}

              <div className="p-3.5 rounded-lg bg-gray-50 border border-gray-200 space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Customer:</span>
                  <span className="font-semibold text-gray-900">
                    {actionModal.payout.user?.fullName || actionModal.payout.user?.phone || "-"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Amount:</span>
                  <span className="font-bold text-gray-900">
                    {formatCurrency(actionModal.payout.amount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Destination:</span>
                  <span className="font-medium text-gray-800 text-right">
                    {actionModal.payout.settlementBank
                      ? `${actionModal.payout.settlementBank.bankName} (${actionModal.payout.settlementBank.accountNumber})`
                      : "-"}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                  Admin Note {actionModal.mode === "reject" ? "(Recommended)" : "(Optional)"}
                </label>
                <textarea
                  rows={3}
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder={
                    actionModal.mode === "approve"
                      ? "Optional approval note..."
                      : "Reason for rejecting this payout..."
                  }
                  disabled={isSubmittingAction}
                  className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 resize-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-3 border-t border-gray-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActionModal(null)}
                  disabled={isSubmittingAction}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmittingAction}
                  className={
                    actionModal.mode === "approve"
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-red-600 hover:bg-red-700 text-white"
                  }
                >
                  {isSubmittingAction ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  ) : null}
                  {actionModal.mode === "approve" ? "Confirm Approval" : "Confirm Rejection"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Verify Payout Reference Modal */}
      {isVerifyOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Verify Payout Reference</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Sync a payout&apos;s live status from Paystack using its Paystack reference or Payout ID.
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsVerifyOpen(false)}
                className="rounded-full"
              >
                <XCircle className="w-5 h-5 text-gray-500" />
              </Button>
            </div>

            <form onSubmit={handleVerifyReference} className="p-6 space-y-4">
              {verifyError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-600 text-sm rounded-md">
                  {verifyError}
                </div>
              )}

              <div className="flex gap-2">
                <Input
                  required
                  placeholder="Enter Paystack reference or Payout ID..."
                  value={verifyRef}
                  onChange={(e) => setVerifyRef(e.target.value)}
                  disabled={isVerifying}
                />
                <Button type="submit" disabled={isVerifying} className="bg-primary text-white shrink-0">
                  {isVerifying ? <Loader2 className="w-4 h-4 animate-spin" /> : "Verify"}
                </Button>
              </div>

              {verifiedPayout && (
                <div className="p-4 rounded-lg bg-gray-50 border border-gray-200 space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900">
                      Payout #{verifiedPayout.id} · {formatCurrency(verifiedPayout.amount)}
                    </span>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                        STATUS_BADGE_MAP[verifiedPayout.status] ||
                        "bg-gray-100 text-gray-600 border-gray-200"
                      }`}
                    >
                      {formatStatus(verifiedPayout.status)}
                    </span>
                  </div>
                  <div className="text-xs text-gray-600 space-y-1 pt-1 border-t border-gray-200">
                    <div>Customer: {verifiedPayout.user?.fullName || verifiedPayout.user?.phone || "-"}</div>
                    <div>
                      Destination:{" "}
                      {verifiedPayout.settlementBank
                        ? `${verifiedPayout.settlementBank.bankName} — ${verifiedPayout.settlementBank.accountNumber}`
                        : "-"}
                    </div>
                    <div className="font-mono">
                      Paystack Ref: {verifiedPayout.paystackReference || "-"}
                    </div>
                    <div className="font-mono">
                      Partner Ref: {verifiedPayout.partnerReference || "-"}
                    </div>
                    <div>Processed At: {formatDate(verifiedPayout.processedAt)}</div>
                    <div>Completed At: {formatDate(verifiedPayout.completedAt)}</div>
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end border-t border-gray-100">
                <Button type="button" variant="outline" onClick={() => setIsVerifyOpen(false)}>
                  Close
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
