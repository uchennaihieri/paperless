"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Loader2,
  RefreshCw,
  Search,
  ChevronLeft,
  ChevronRight,
  FileCheck,
  FileJson,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RotateCcw,
  Ban,
  Filter,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { esaveFetch, extractESaveError } from "@/lib/esaveApi";

export enum ReconciliationEntityType {
  DEPOSIT = "DEPOSIT",
  PAYOUT = "PAYOUT",
  SAVINGS_PAYMENT_ATTEMPT = "SAVINGS_PAYMENT_ATTEMPT",
  SAVINGS_MOVEMENT_MATCH = "SAVINGS_MOVEMENT_MATCH",
  SAVINGS_ACCOUNT_CREATION = "SAVINGS_ACCOUNT_CREATION",
  SAVINGS_ACCOUNT_MATCH = "SAVINGS_ACCOUNT_MATCH",
  SAVINGS_ACCOUNT_PRESENCE = "SAVINGS_ACCOUNT_PRESENCE",
}

export enum ReconciliationStatus {
  OPEN = "OPEN",
  PROCESSING = "PROCESSING",
  RESOLVED_AUTO = "RESOLVED_AUTO",
  RESOLVED_ADMIN = "RESOLVED_ADMIN",
  DISMISSED = "DISMISSED",
}

export enum ReconciliationSeverity {
  WARNING = "WARNING",
  CRITICAL = "CRITICAL",
}

export enum ReconciliationVerificationStatus {
  UNVERIFIED = "UNVERIFIED",
  VERIFIED_MATCH = "VERIFIED_MATCH",
  VERIFIED_MISMATCH = "VERIFIED_MISMATCH",
  PROVIDER_UNAVAILABLE = "PROVIDER_UNAVAILABLE",
}

export enum ReconciliationDetectedBy {
  WEBHOOK = "WEBHOOK",
  SWEEP = "SWEEP",
  MANUAL = "MANUAL",
}

export enum ReconciliationResolutionAction {
  MARK_VERIFIED_SUCCESS = "MARK_VERIFIED_SUCCESS",
  MARK_VERIFIED_FAILURE = "MARK_VERIFIED_FAILURE",
  TRIGGER_EXISTING_REVERSAL = "TRIGGER_EXISTING_REVERSAL",
  RETRY_VERIFICATION = "RETRY_VERIFICATION",
  DISMISS_FALSE_POSITIVE = "DISMISS_FALSE_POSITIVE",
}

export interface ReconciliationCaseDto {
  id: string;
  entityType: ReconciliationEntityType;
  entityId: string | null;
  userId: string | null;
  reference: string | null;
  correlationId?: string | null;
  reason: string;
  status: ReconciliationStatus;
  severity: ReconciliationSeverity;
  verificationStatus: ReconciliationVerificationStatus;
  detectedBy: ReconciliationDetectedBy;
  resolutionAction: ReconciliationResolutionAction | null;
  resolutionNote: string | null;
  resolvedById: string | null;
  lastVerifiedAt: string | null;
  nextRetryAt: string | null;
  attemptCount: number;
  payload: Record<string, any> | null;
  createdAt: string;
  updatedAt: string;
}

interface PageDto<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  hasNext: boolean;
}

const STATUS_BADGE: Record<string, string> = {
  OPEN: "bg-amber-50 text-amber-700 border-amber-200",
  PROCESSING: "bg-blue-50 text-blue-700 border-blue-200",
  RESOLVED_AUTO: "bg-emerald-50 text-emerald-700 border-emerald-200",
  RESOLVED_ADMIN: "bg-emerald-50 text-emerald-700 border-emerald-200",
  DISMISSED: "bg-gray-100 text-gray-600 border-gray-200",
};

const SEVERITY_BADGE: Record<string, string> = {
  CRITICAL: "bg-red-50 text-red-700 border-red-200",
  WARNING: "bg-amber-50 text-amber-700 border-amber-200",
};

const VERIFICATION_BADGE: Record<string, string> = {
  UNVERIFIED: "bg-gray-100 text-gray-600 border-gray-200",
  VERIFIED_MATCH: "bg-emerald-50 text-emerald-700 border-emerald-200",
  VERIFIED_MISMATCH: "bg-red-50 text-red-700 border-red-200",
  PROVIDER_UNAVAILABLE: "bg-orange-50 text-orange-700 border-orange-200",
};

function formatEnum(val: string | null | undefined) {
  if (!val) return "-";
  return val.replace(/_/g, " ");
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

export default function ReconciliationDashboard() {
  const [cases, setCases] = useState<ReconciliationCaseDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [bannerMsg, setBannerMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Pagination & Server-side Filters
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [hasNext, setHasNext] = useState(false);
  const [total, setTotal] = useState(0);

  const [filterStatus, setFilterStatus] = useState<string>(ReconciliationStatus.OPEN);
  const [filterEntityType, setFilterEntityType] = useState<string>("ALL");
  const [filterSeverity, setFilterSeverity] = useState<string>("ALL");
  const [filterDetectedBy, setFilterDetectedBy] = useState<string>("ALL");
  const [filterUserId, setFilterUserId] = useState<string>("");
  const [localSearch, setLocalSearch] = useState<string>("");

  // Inspector & Action Modal
  const [selectedCase, setSelectedCase] = useState<ReconciliationCaseDto | null>(null);
  const [loadingCaseDetail, setLoadingCaseDetail] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  // Resolution Form State inside Inspector Modal
  const [resolutionAction, setResolutionAction] = useState<ReconciliationResolutionAction>(
    ReconciliationResolutionAction.MARK_VERIFIED_SUCCESS
  );
  const [resolutionNote, setResolutionNote] = useState("");
  const [savingsId, setSavingsId] = useState("");
  const [savingsAccountNumber, setSavingsAccountNumber] = useState("");
  const [isSubmittingResolution, setIsSubmittingResolution] = useState(false);
  const [modalError, setModalError] = useState("");

  const fetchCases = useCallback(
    async (currentPage: number) => {
      setIsLoading(true);
      setErrorMsg("");
      try {
        const queryParams = new URLSearchParams({
          page: String(currentPage),
          pageSize: String(pageSize),
        });

        if (filterStatus !== "ALL") queryParams.append("status", filterStatus);
        if (filterEntityType !== "ALL") queryParams.append("entityType", filterEntityType);
        if (filterSeverity !== "ALL") queryParams.append("severity", filterSeverity);
        if (filterDetectedBy !== "ALL") queryParams.append("detectedBy", filterDetectedBy);
        if (filterUserId.trim()) queryParams.append("userId", filterUserId.trim());

        const res = await esaveFetch(`/v1/admin/reconciliation-cases?${queryParams.toString()}`);
        if (res.status === 401) return;

        const responseJson = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            res.status === 403
              ? "Access denied: you do not have the Reconciliation admin scope."
              : extractESaveError(responseJson, "Failed to fetch reconciliation cases")
          );
        }

        const payload: PageDto<ReconciliationCaseDto> = responseJson.data;
        setCases(payload?.data || []);
        setHasNext(Boolean(payload?.hasNext));
        setTotal(payload?.total || 0);
      } catch (err: any) {
        setErrorMsg(err.message || "Failed to fetch reconciliation cases");
      } finally {
        setIsLoading(false);
      }
    },
    [filterStatus, filterEntityType, filterSeverity, filterDetectedBy, filterUserId]
  );

  useEffect(() => {
    fetchCases(page);
  }, [page, fetchCases]);

  const handleInspectCase = async (item: ReconciliationCaseDto) => {
    setSelectedCase(item);
    setModalError("");
    setResolutionAction(ReconciliationResolutionAction.MARK_VERIFIED_SUCCESS);
    setResolutionNote("");
    setSavingsId("");
    setSavingsAccountNumber("");
    setLoadingCaseDetail(true);

    try {
      const res = await esaveFetch(`/v1/admin/reconciliation-cases/${item.id}`);
      if (res.status === 401) return;
      const json = await res.json().catch(() => null);
      if (res.ok && json?.data) {
        setSelectedCase(json.data);
      }
    } catch {
      // Keep list item snapshot if detail refresh fails
    } finally {
      setLoadingCaseDetail(false);
    }
  };

  const handleRetryCase = async (caseItem: ReconciliationCaseDto) => {
    setRetryingId(caseItem.id);
    setModalError("");
    try {
      const res = await esaveFetch(`/v1/admin/reconciliation-cases/${caseItem.id}/retry`, {
        method: "POST",
      });
      if (res.status === 401) return;

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          res.status === 403
            ? "Access denied: you do not have the Reconciliation admin scope."
            : extractESaveError(json, "Failed to retry verification")
        );
      }

      const updated: ReconciliationCaseDto | undefined = json.data;
      if (selectedCase?.id === caseItem.id && updated) {
        setSelectedCase(updated);
      }
      setBannerMsg({
        type: "success",
        text: `Verification retry queued for Case #${caseItem.id}.`,
      });
      fetchCases(page);
    } catch (err: any) {
      if (selectedCase?.id === caseItem.id) {
        setModalError(err.message || "Failed to retry verification");
      } else {
        setBannerMsg({ type: "error", text: err.message || "Failed to retry verification" });
      }
    } finally {
      setRetryingId(null);
    }
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase) return;

    setIsSubmittingResolution(true);
    setModalError("");

    try {
      const payload: Record<string, string> = {
        action: resolutionAction,
      };
      if (resolutionNote.trim()) {
        payload.note = resolutionNote.trim();
      }
      if (
        resolutionAction === ReconciliationResolutionAction.MARK_VERIFIED_SUCCESS &&
        selectedCase.entityType === ReconciliationEntityType.SAVINGS_MOVEMENT_MATCH &&
        savingsId.trim()
      ) {
        payload.savingsId = savingsId.trim();
      }
      if (
        resolutionAction === ReconciliationResolutionAction.MARK_VERIFIED_SUCCESS &&
        selectedCase.entityType === ReconciliationEntityType.SAVINGS_ACCOUNT_MATCH &&
        savingsAccountNumber.trim()
      ) {
        payload.savingsAccountNumber = savingsAccountNumber.trim();
      }

      const res = await esaveFetch(`/v1/admin/reconciliation-cases/${selectedCase.id}/resolve`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (res.status === 401) return;

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          res.status === 403
            ? "Access denied: you do not have the Reconciliation admin scope."
            : extractESaveError(json, "Failed to resolve case")
        );
      }

      setSelectedCase(null);
      setBannerMsg({
        type: "success",
        text: `Case #${selectedCase.id} resolved with action: ${formatEnum(resolutionAction)}.`,
      });
      fetchCases(page);
    } catch (err: any) {
      setModalError(err.message || "Failed to resolve case");
    } finally {
      setIsSubmittingResolution(false);
    }
  };

  const handleDismissCase = async () => {
    if (!selectedCase) return;
    setIsSubmittingResolution(true);
    setModalError("");

    try {
      const body = resolutionNote.trim() ? { note: resolutionNote.trim() } : {};
      const res = await esaveFetch(`/v1/admin/reconciliation-cases/${selectedCase.id}/dismiss`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (res.status === 401) return;

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          res.status === 403
            ? "Access denied: you do not have the Reconciliation admin scope."
            : extractESaveError(json, "Failed to dismiss case")
        );
      }

      setSelectedCase(null);
      setBannerMsg({
        type: "success",
        text: `Case #${selectedCase.id} dismissed.`,
      });
      fetchCases(page);
    } catch (err: any) {
      setModalError(err.message || "Failed to dismiss case");
    } finally {
      setIsSubmittingResolution(false);
    }
  };

  const visibleCases = cases.filter((c) => {
    const q = localSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.id.toLowerCase().includes(q) ||
      (c.reference || "").toLowerCase().includes(q) ||
      (c.entityId || "").toLowerCase().includes(q) ||
      (c.reason || "").toLowerCase().includes(q) ||
      (c.correlationId || "").toLowerCase().includes(q)
    );
  });

  const isCaseActionable = (c: ReconciliationCaseDto) =>
    c.status === ReconciliationStatus.OPEN || c.status === ReconciliationStatus.PROCESSING;

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Reconciliation Cases</h2>
          <p className="text-sm text-gray-500 mt-1">
            Review stuck, mismatched, or failed deposits, payouts, and savings movements.
          </p>
        </div>
        <Button
          onClick={() => fetchCases(page)}
          variant="outline"
          className="flex items-center gap-2 border-gray-200"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} /> Refresh
        </Button>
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
        {/* Filter Toolbar */}
        <div className="p-4 border-b border-gray-100 space-y-3 bg-gray-50/50">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                placeholder="Filter ref, reason, ID..."
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                className="pl-9 bg-white border-gray-200 focus-visible:ring-primary/20"
              />
            </div>

            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-gray-400 hidden sm:block" />
              <select
                value={filterStatus}
                onChange={(e) => {
                  setFilterStatus(e.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
              >
                <option value="ALL">All Statuses</option>
                {Object.values(ReconciliationStatus).map((s) => (
                  <option key={s} value={s}>
                    {formatEnum(s)}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={filterEntityType}
              onChange={(e) => {
                setFilterEntityType(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
            >
              <option value="ALL">All Entity Types</option>
              {Object.values(ReconciliationEntityType).map((t) => (
                <option key={t} value={t}>
                  {formatEnum(t)}
                </option>
              ))}
            </select>

            <select
              value={filterSeverity}
              onChange={(e) => {
                setFilterSeverity(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
            >
              <option value="ALL">All Severities</option>
              <option value={ReconciliationSeverity.CRITICAL}>Critical</option>
              <option value={ReconciliationSeverity.WARNING}>Warning</option>
            </select>

            <select
              value={filterDetectedBy}
              onChange={(e) => {
                setFilterDetectedBy(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
            >
              <option value="ALL">All Sources</option>
              <option value={ReconciliationDetectedBy.WEBHOOK}>Webhook</option>
              <option value={ReconciliationDetectedBy.SWEEP}>Sweep</option>
              <option value={ReconciliationDetectedBy.MANUAL}>Manual</option>
            </select>

            <Input
              placeholder="User ID"
              value={filterUserId}
              onChange={(e) => {
                setFilterUserId(e.target.value.replace(/[^\d]/g, ""));
                setPage(1);
              }}
              className="w-32 bg-white border-gray-200 focus-visible:ring-primary/20"
            />

            <div className="ml-auto text-sm text-gray-500 font-medium bg-white px-3 py-1.5 rounded-md border border-gray-200 shrink-0">
              Total Cases: {total}
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto min-h-[380px]">
          {isLoading ? (
            <div className="p-12 flex flex-col items-center justify-center text-gray-400">
              <Loader2 className="w-8 h-8 animate-spin text-primary/60 mb-4" />
              <p>Loading reconciliation cases...</p>
            </div>
          ) : errorMsg ? (
            <div className="p-12 text-center text-red-500">
              <p>{errorMsg}</p>
              <Button onClick={() => fetchCases(page)} variant="outline" className="mt-4">
                Retry
              </Button>
            </div>
          ) : visibleCases.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <FileCheck className="w-12 h-12 text-gray-200 mb-3 mx-auto" />
              <p>No reconciliation cases found matching your criteria.</p>
              <Button
                onClick={() => {
                  setFilterStatus("ALL");
                  setFilterEntityType("ALL");
                  setFilterSeverity("ALL");
                  setFilterDetectedBy("ALL");
                  setFilterUserId("");
                  setLocalSearch("");
                  setPage(1);
                }}
                variant="link"
                className="mt-2"
              >
                Reset filters
              </Button>
            </div>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-gray-500 uppercase bg-gray-50/80 border-b border-gray-100">
                <tr>
                  <th className="px-6 py-4 font-semibold">Created</th>
                  <th className="px-6 py-4 font-semibold">Entity & Ref</th>
                  <th className="px-6 py-4 font-semibold">Reason</th>
                  <th className="px-6 py-4 font-semibold">Severity</th>
                  <th className="px-6 py-4 font-semibold">Verification</th>
                  <th className="px-6 py-4 font-semibold">Status</th>
                  <th className="px-6 py-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visibleCases.map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-gray-700 font-medium">{formatDate(item.createdAt)}</div>
                      <div className="text-xs text-gray-400">
                        Case #{item.id} · {item.attemptCount} attempt{item.attemptCount === 1 ? "" : "s"}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-block font-semibold text-gray-900 bg-gray-100 px-2 py-0.5 rounded text-xs border border-gray-200">
                        {formatEnum(item.entityType)}
                      </span>
                      <div
                        className="text-xs font-mono text-gray-500 mt-1 truncate max-w-[180px]"
                        title={item.reference || item.entityId || ""}
                      >
                        {item.reference || (item.entityId ? `Entity #${item.entityId}` : "-")}
                      </div>
                    </td>
                    <td className="px-6 py-4 max-w-[240px]">
                      <div className="text-gray-700 truncate" title={item.reason}>
                        {item.reason}
                      </div>
                      <div className="text-xs text-gray-400 mt-0.5">
                        Source: {item.detectedBy}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          SEVERITY_BADGE[item.severity] ||
                          "bg-gray-100 text-gray-600 border-gray-200"
                        }`}
                      >
                        {item.severity}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          VERIFICATION_BADGE[item.verificationStatus] ||
                          "bg-gray-100 text-gray-600 border-gray-200"
                        }`}
                      >
                        {formatEnum(item.verificationStatus)}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          STATUS_BADGE[item.status] ||
                          "bg-gray-100 text-gray-600 border-gray-200"
                        }`}
                      >
                        {formatEnum(item.status)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        {isCaseActionable(item) && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={retryingId === item.id}
                            onClick={() => handleRetryCase(item)}
                            className="h-8 px-2.5 text-xs border-gray-200"
                            title="Retry Verification"
                          >
                            <RotateCcw
                              className={`w-3.5 h-3.5 mr-1 ${
                                retryingId === item.id ? "animate-spin" : ""
                              }`}
                            />
                            Retry
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleInspectCase(item)}
                          className="text-primary hover:text-primary hover:bg-primary/10 h-8"
                        >
                          <FileJson className="w-4 h-4 mr-1.5" /> Inspect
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
        {!isLoading && cases.length > 0 && (page > 1 || hasNext) && (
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
                <ChevronLeft className="w-4 h-4 mr-1" /> Previous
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

      {/* Case Inspector & Resolution Modal */}
      {selectedCase && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="p-6 border-b border-gray-100 flex items-start justify-between bg-gray-50/50">
              <div>
                <h3 className="text-xl font-bold text-gray-900 flex items-center gap-3 flex-wrap">
                  Reconciliation Case
                  <span className="text-sm font-mono font-medium text-gray-500 bg-gray-200/60 px-2 py-0.5 rounded">
                    #{selectedCase.id}
                  </span>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                      STATUS_BADGE[selectedCase.status] ||
                      "bg-gray-100 text-gray-600 border-gray-200"
                    }`}
                  >
                    {formatEnum(selectedCase.status)}
                  </span>
                </h3>
                <p className="text-sm text-gray-600 mt-1.5">{selectedCase.reason}</p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSelectedCase(null)}
                className="rounded-full hover:bg-gray-200"
              >
                <XCircle className="w-5 h-5 text-gray-500" />
              </Button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 bg-white space-y-6">
              {loadingCaseDetail && (
                <div className="flex items-center gap-2 text-xs text-gray-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Refreshing latest case data...
                </div>
              )}

              {modalError && (
                <div className="p-3 rounded-md bg-red-50 border border-red-200 text-red-600 text-sm">
                  {modalError}
                </div>
              )}

              {/* Context Metadata Grid */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="block text-xs font-bold text-gray-400 uppercase mb-1">
                    Entity Type
                  </span>
                  <span className="text-sm font-semibold text-gray-900">
                    {formatEnum(selectedCase.entityType)}
                  </span>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="block text-xs font-bold text-gray-400 uppercase mb-1">
                    Reference
                  </span>
                  <span
                    className="text-sm font-mono text-gray-900 truncate block"
                    title={selectedCase.reference || ""}
                  >
                    {selectedCase.reference || "-"}
                  </span>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="block text-xs font-bold text-gray-400 uppercase mb-1">
                    Verification
                  </span>
                  <span className="text-sm font-semibold text-gray-900">
                    {formatEnum(selectedCase.verificationStatus)}
                  </span>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="block text-xs font-bold text-gray-400 uppercase mb-1">
                    Attempts / Last Verified
                  </span>
                  <span className="text-xs font-medium text-gray-800 block">
                    {selectedCase.attemptCount} · {formatDate(selectedCase.lastVerifiedAt)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="block font-bold text-gray-400 uppercase mb-1">Entity ID</span>
                  <span className="font-mono text-gray-800">{selectedCase.entityId || "-"}</span>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="block font-bold text-gray-400 uppercase mb-1">User ID</span>
                  <span className="font-mono text-gray-800">{selectedCase.userId || "-"}</span>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="block font-bold text-gray-400 uppercase mb-1">Detected By</span>
                  <span className="font-semibold text-gray-800">{selectedCase.detectedBy}</span>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="block font-bold text-gray-400 uppercase mb-1">
                    Correlation ID
                  </span>
                  <span
                    className="font-mono text-gray-800 truncate block"
                    title={selectedCase.correlationId || ""}
                  >
                    {selectedCase.correlationId || "-"}
                  </span>
                </div>
              </div>

              {selectedCase.resolutionAction && (
                <div className="p-4 rounded-lg bg-emerald-50/60 border border-emerald-200 text-sm">
                  <div className="font-semibold text-emerald-900">
                    Resolution: {formatEnum(selectedCase.resolutionAction)}
                  </div>
                  {selectedCase.resolutionNote && (
                    <p className="text-emerald-800 text-xs mt-1">
                      Note: {selectedCase.resolutionNote}
                    </p>
                  )}
                </div>
              )}

              {/* Evidence Payload */}
              <div>
                <h4 className="text-sm font-bold text-gray-700 mb-2">Case Evidence Payload</h4>
                <div className="bg-gray-900 rounded-xl p-4 overflow-x-auto max-h-64 shadow-inner">
                  <pre className="text-xs text-emerald-400 font-mono leading-relaxed">
                    {selectedCase.payload
                      ? JSON.stringify(selectedCase.payload, null, 2)
                      : "// No payload recorded"}
                  </pre>
                </div>
              </div>

              {/* Admin Resolution Controls */}
              {isCaseActionable(selectedCase) && (
                <form
                  onSubmit={handleResolveSubmit}
                  className="p-5 rounded-xl bg-gray-50 border border-gray-200 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-gray-900">Admin Resolution Action</h4>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={retryingId === selectedCase.id || isSubmittingResolution}
                      onClick={() => handleRetryCase(selectedCase)}
                      className="h-8 text-xs bg-white"
                    >
                      <RotateCcw
                        className={`w-3.5 h-3.5 mr-1.5 ${
                          retryingId === selectedCase.id ? "animate-spin" : ""
                        }`}
                      />
                      Re-run Provider Verification
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                        Action *
                      </label>
                      <select
                        value={resolutionAction}
                        onChange={(e) =>
                          setResolutionAction(e.target.value as ReconciliationResolutionAction)
                        }
                        disabled={isSubmittingResolution}
                        className="w-full h-10 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
                      >
                        {Object.values(ReconciliationResolutionAction).map((act) => (
                          <option key={act} value={act}>
                            {formatEnum(act)}
                          </option>
                        ))}
                      </select>
                    </div>

                    {resolutionAction === ReconciliationResolutionAction.MARK_VERIFIED_SUCCESS &&
                      selectedCase.entityType === ReconciliationEntityType.SAVINGS_MOVEMENT_MATCH && (
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                            Target Savings ID (Ambiguous Movement Match)
                          </label>
                          <Input
                            placeholder="Numeric savings ID"
                            value={savingsId}
                            onChange={(e) => setSavingsId(e.target.value.replace(/[^\d]/g, ""))}
                            disabled={isSubmittingResolution}
                            className="bg-white"
                          />
                        </div>
                      )}

                    {resolutionAction === ReconciliationResolutionAction.MARK_VERIFIED_SUCCESS &&
                      selectedCase.entityType === ReconciliationEntityType.SAVINGS_ACCOUNT_MATCH && (
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                            FINCA Savings Account Number
                          </label>
                          <Input
                            placeholder="Matched FINCA account number"
                            value={savingsAccountNumber}
                            onChange={(e) => setSavingsAccountNumber(e.target.value)}
                            disabled={isSubmittingResolution}
                            className="bg-white"
                          />
                        </div>
                      )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                      Resolution / Dismissal Note (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={resolutionNote}
                      onChange={(e) => setResolutionNote(e.target.value)}
                      placeholder="Document why this action is being taken..."
                      disabled={isSubmittingResolution}
                      className="w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 resize-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-gray-200">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSubmittingResolution}
                      onClick={handleDismissCase}
                      className="border-gray-300 text-gray-700 hover:bg-gray-100"
                    >
                      <Ban className="w-4 h-4 mr-1.5" /> Dismiss False Positive
                    </Button>
                    <Button
                      type="submit"
                      disabled={isSubmittingResolution}
                      className="bg-primary text-white hover:bg-primary/90"
                    >
                      {isSubmittingResolution ? (
                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 mr-1.5" />
                      )}
                      Apply Resolution
                    </Button>
                  </div>
                </form>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-gray-100 bg-gray-50 flex justify-end">
              <Button variant="outline" onClick={() => setSelectedCase(null)}>
                Close Inspector
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
