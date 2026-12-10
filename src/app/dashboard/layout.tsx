"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { OfflineIndicator } from "@/components/OfflineIndicator";
import {
  Building2, FileText, CheckSquare, PenTool, LayoutDashboard,
  LogOut, Users, BarChart2, Menu, X, History, Settings, ShieldCheck, Zap, BookOpen,
  FolderOpen, Smartphone, UserPlus, PhoneCall, Bug, Activity, TrendingUp, DollarSign, FileCheck
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useState, useRef, useEffect } from "react";
import { HistoryModal } from "@/components/HistoryModal";
import { SettingsModal } from "@/components/SettingsModal";
import { AuditTrailModal } from "@/components/AuditTrailModal";
import { BugsAndFixesModal } from "@/components/BugsAndFixesModal";
import { SessionGuard } from "@/components/SessionGuard";
import { FilingsModal } from "@/components/FilingsModal";
import SwapDelegateModal from "@/components/SwapDelegateModal";
import { CrmModal } from "@/components/CrmModal";
import { getProfile } from "@/app/actions/profile";
import { ESaveLoginModal } from "@/components/ESaveLoginModal";
import { useRouter } from "next/navigation";
import {
  ESaveAdminScope,
  esaveFetch,
  getESaveFirstRoute,
  getESaveScopes,
  getESaveToken,
  logoutESave,
  setESaveScopesStorage,
} from "@/lib/esaveApi";

const navigation = [
  { name: "Workflow", href: "/dashboard/workflow", icon: LayoutDashboard },
  { name: "Forms", href: "/dashboard/forms", icon: FileText },
  { name: "Extended Services", href: "/dashboard/account-services", icon: Zap },
  { name: "Action", href: "/dashboard/action", icon: CheckSquare },
  { name: "Signature", href: "/dashboard/signature", icon: PenTool },
  { name: "Reports", href: "/dashboard/reports", icon: BarChart2 },
  { name: "Teams", href: "/dashboard/teams", icon: Users },
  { name: "Templates", href: "/dashboard/templates", icon: FileText },
  { name: "App Download", href: "/dashboard/app-download", icon: Smartphone },
];

const esaveNavigation: Array<{
  name: string;
  href: string;
  scope: ESaveAdminScope;
  icon: any;
}> = [
  { name: "Health", href: "/dashboard/esave/health", scope: "health", icon: Activity },
  { name: "Audit", href: "/dashboard/esave/audit", scope: "audit", icon: ShieldCheck },
  { name: "Rate", href: "/dashboard/esave/rate", scope: "rate", icon: TrendingUp },
  { name: "Team", href: "/dashboard/esave/team", scope: "team", icon: Users },
  { name: "Bank Management", href: "/dashboard/esave/bank", scope: "bank_management", icon: Building2 },
  { name: "Payout", href: "/dashboard/esave/payout", scope: "payout", icon: DollarSign },
  { name: "Reconciliation", href: "/dashboard/esave/reconciliation", scope: "reconciliation", icon: FileCheck },
  { name: "System Config", href: "/dashboard/esave/system-config", scope: "system", icon: Settings },
];


export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, status } = useSession();
  
  const isESaveMode = pathname.startsWith("/dashboard/esave");
  const [eSaveScopes, setESaveScopes] = useState<ESaveAdminScope[] | null>(null);

  useEffect(() => {
    if (!isESaveMode) return;
    const token = getESaveToken();
    if (!token) {
      setESaveScopes([]);
      return;
    }

    // Hydrate immediately from the scopes returned by POST /v1/auth/admin/login
    const cachedScopes = getESaveScopes();
    setESaveScopes(cachedScopes);

    // Sync latest scopes from eSaveBackend so scope updates take effect without re-login
    let cancelled = false;
    esaveFetch("/v1/users/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json) return;
        const user = json.data || json;
        if (Array.isArray(user?.scopes)) {
          setESaveScopes(user.scopes);
          setESaveScopesStorage(user.scopes);
        }
      })
      .catch((err) => {
        console.error("Failed to sync eSave scopes", err);
      });

    return () => {
      cancelled = true;
    };
  }, [isESaveMode]);

  // Find the exact active role from session
  const roles = session?.user && (session.user as any).roles ? JSON.parse((session.user as any).roles) : [];
  const activeRoleId = session?.user && (session.user as any).activeRoleId;
  const activeRole = roles.find((r: any) => r.id === activeRoleId) || roles[0];
  const isAdmin = activeRole?.user_role?.toLowerCase() === "administrator" || activeRole?.specialAccess?.toLowerCase().includes("administrator");
  const canAccessESave =
    isAdmin ||
    activeRole?.specialAccess?.toLowerCase().includes("e-save") ||
    activeRole?.specialAccess?.toLowerCase().includes("esave");

  const filteredESaveNavigation = esaveNavigation.filter((item) => {
    if (eSaveScopes === null) return false;
    return eSaveScopes.includes(item.scope);
  });

  const currentNavigation = isESaveMode ? filteredESaveNavigation : navigation;


  const handleSignOut = async () => {
    await logoutESave();
    signOut({ callbackUrl: "/" });
  };

  const handleSwitchToFincaLite = async () => {
    setIsAvatarMenuOpen(false);
    await logoutESave();
    router.push("/dashboard/workflow");
  };

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAvatarMenuOpen, setIsAvatarMenuOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen]       = useState(false);
  const [isFilingsOpen, setIsFilingsOpen]       = useState(false);
  const [isSettingsOpen, setIsSettingsOpen]     = useState(false);
  const [isAuditOpen, setIsAuditOpen]           = useState(false);
  const [isBugsAndFixesOpen, setIsBugsAndFixesOpen] = useState(false);
  const [isSwapDelegateOpen, setIsSwapDelegateOpen] = useState(false);
  const [isCrmOpen, setIsCrmOpen] = useState(false);
  const [isESaveModalOpen, setIsESaveModalOpen] = useState(false);
  const avatarMenuRef = useRef<HTMLDivElement>(null);

  const [profileImage, setProfileImage] = useState<string | null>(null);

  useEffect(() => {
    if ((session?.user as any)?.hasProfileImage) {
      getProfile().then(profile => {
        if (profile?.profileImage) {
          setProfileImage(profile.profileImage);
        }
      });
    }
  }, [session]);

  // Listen for open-file-room event
  useEffect(() => {
    const handleOpenFileRoom = () => setIsFilingsOpen(true);
    window.addEventListener('open-file-room', handleOpenFileRoom);
    return () => window.removeEventListener('open-file-room', handleOpenFileRoom);
  }, []);

  // Close avatar menu when clicking outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (avatarMenuRef.current && !avatarMenuRef.current.contains(e.target as Node)) {
        setIsAvatarMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // E-Save Token & Route Scope Guard
  useEffect(() => {
    if (!isESaveMode) return;
    const token = getESaveToken();
    if (!token) {
      router.push("/dashboard/workflow");
      return;
    }
    if (eSaveScopes === null) return;

    const matchedItem = esaveNavigation.find((item) => pathname.startsWith(item.href));
    if (matchedItem && !eSaveScopes.includes(matchedItem.scope)) {
      const fallbackRoute = getESaveFirstRoute(eSaveScopes);
      router.replace(fallbackRoute || "/dashboard/workflow");
    }
  }, [isESaveMode, pathname, router, eSaveScopes]);

  if (status === "loading") {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center">
        <img src="/logo.png" alt="FINCALite Logo" className="h-16 w-16 animate-pulse mb-6 object-contain opacity-50 rounded-full" />
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-primary animate-bounce [animation-delay:-0.3s]" />
          <div className="w-2.5 h-2.5 rounded-full bg-primary animate-bounce [animation-delay:-0.15s]" />
          <div className="w-2.5 h-2.5 rounded-full bg-primary animate-bounce" />
        </div>
        <p className="mt-4 text-sm font-medium text-gray-400">Authenticating...</p>
      </div>
    );
  }

  return (
    <>
    <div className="min-h-screen bg-gray-50 flex">
      {/* Mobile Sidebar Overlay */}
      {isMobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 md:hidden" 
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={cn(
        "w-64 bg-white border-r border-gray-200 flex flex-col fixed inset-y-0 z-50 transition-transform duration-300 md:translate-x-0",
        isMobileMenuOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="h-16 flex items-center justify-between px-6 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-2 text-primary font-bold text-xl">
            {isESaveMode ? (
              <>
                <Building2 className="h-8 w-8 text-primary" />
                E-Save
              </>
            ) : (
              <>
                <img src="/logo.png" alt="FINCALite Logo" className="h-8 object-contain rounded-full" />
                FINCALite
              </>
            )}
          </div>
          <button className="md:hidden p-1 text-gray-500" onClick={() => setIsMobileMenuOpen(false)}>
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Active Role Card */}
        {activeRole && (
          <div className="mx-4 mt-4 p-3 bg-gray-50 border border-gray-100 rounded-lg">
            <div className="text-xs font-semibold text-gray-500 uppercase">Active Role</div>
            <div className="font-medium text-sm text-gray-900 mt-1 truncate">{activeRole.branch}</div>
            <div className="text-xs text-primary font-medium truncate">{activeRole.user_role}</div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto py-4 flex flex-col gap-1 px-3 mt-2">
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 px-3">
            Navigation
          </div>
          {currentNavigation
            .filter((item) => {
              // App Download is rendered as its own button below — not a standard nav link
              if (item.name === "App Download") return false;
              if (item.name === "Teams" || item.name === "Templates") {
                return isAdmin;
              }
              return true;
            })
            .map((item) => {
              const isActive = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary/5 text-primary"
                      : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                  )}
                >
                  <item.icon className={cn("h-5 w-5", isActive ? "text-primary" : "text-gray-400")} />
                  {item.name}
                </Link>
              );
            })}

          {/* Download App Button — shown to all users */}
          <div className="mt-3 pt-3 border-t border-gray-100">
            <Link
              href="/dashboard/app-download"
              id="download-app-nav-btn"
              onClick={() => setIsMobileMenuOpen(false)}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-semibold transition-all w-full",
                pathname === "/dashboard/app-download"
                  ? "bg-primary text-white shadow-md shadow-primary/30"
                  : "bg-primary/5 text-primary hover:bg-primary hover:text-white hover:shadow-md hover:shadow-primary/30 border border-primary/20 hover:border-primary"
              )}
            >
              <Smartphone className="h-5 w-5 shrink-0" />
              <span>Download App</span>
            </Link>
          </div>
        </div>
      </div>


      {/* Main Content */}
      <div className="flex-1 md:ml-64 flex flex-col min-h-screen min-w-0 transition-all duration-300">
        <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-4 md:px-8 shrink-0 sticky top-0 z-40">
          <div className="flex items-center gap-3">
            <button 
              className="md:hidden p-2 -ml-2 text-gray-600 hover:bg-gray-100 rounded-md cursor-pointer"
              onClick={() => setIsMobileMenuOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-xl font-semibold text-gray-800 hidden sm:block">
              {(isESaveMode ? esaveNavigation : navigation).find((item) => pathname.startsWith(item.href))?.name || "Dashboard"}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <OfflineIndicator />
            <div className="hidden sm:block text-sm font-medium text-gray-700">
              {activeRole?.user_name || session?.user?.name || "User"}
            </div>

            {/* Avatar button + dropdown */}
            <div className="relative" ref={avatarMenuRef}>
              <button
                onClick={() => setIsAvatarMenuOpen((v) => !v)}
                className="h-8 w-8 rounded-full flex items-center justify-center text-white text-sm font-medium uppercase hover:ring-2 hover:ring-primary/40 transition-all cursor-pointer overflow-hidden"
                aria-label="User menu"
                style={{ backgroundColor: (session?.user as any)?.hasProfileImage ? 'transparent' : undefined }}
              >
                {(session?.user as any)?.hasProfileImage && profileImage ? (
                  <img 
                    src={profileImage} 
                    alt="Profile" 
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="h-8 w-8 bg-primary rounded-full flex items-center justify-center">
                    {activeRole?.user_name ? activeRole.user_name.charAt(0) : "U"}
                  </span>
                )}
              </button>

              {isAvatarMenuOpen && (
                <div className="absolute right-0 top-10 w-48 bg-white rounded-xl shadow-lg border border-gray-100 py-1.5 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="px-3 py-2 border-b border-gray-100 mb-1">
                    <p className="text-xs font-semibold text-gray-900 truncate">{activeRole?.user_name || session?.user?.name}</p>
                    <p className="text-xs text-gray-400 truncate">{activeRole?.finca_email || ""}</p>
                  </div>
                  <button
                    onClick={() => { setIsHistoryOpen(true); setIsAvatarMenuOpen(false); }}
                    className="w-full flex items-center gap-3 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    <History className="w-4 h-4 text-gray-400" /> History
                  </button>
                  <button 
                    className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2 transition-colors"
                    onClick={() => { setIsFilingsOpen(true); setIsAvatarMenuOpen(false); }}
                  >
                    <FolderOpen className="w-4 h-4 text-gray-400" /> File Room
                  </button>
                  {activeRole?.specialAccess?.toLowerCase().includes("control") && (
                    <button
                      onClick={() => { setIsAuditOpen(true); setIsAvatarMenuOpen(false); }}
                      className="w-full flex items-center gap-3 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4 text-gray-400" /> Audit Trail
                    </button>
                  )}
                  <button
                    onClick={() => { setIsBugsAndFixesOpen(true); setIsAvatarMenuOpen(false); }}
                    className="w-full flex items-center gap-3 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    <Bug className="w-4 h-4 text-gray-400" /> Bugs and Fixes
                  </button>
                  <button
                    onClick={() => { setIsCrmOpen(true); setIsAvatarMenuOpen(false); }}
                    className="w-full flex items-center gap-3 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    <PhoneCall className="w-4 h-4 text-gray-400" /> Mini CRM
                  </button>
                  <button
                    onClick={() => { setIsSettingsOpen(true); setIsAvatarMenuOpen(false); }}
                    className="w-full flex items-center gap-3 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    <Settings className="w-4 h-4 text-gray-400" /> Settings
                  </button>

                  <div className="border-t border-gray-100 mt-1 pt-1">
                    {isESaveMode && (
                      <button
                        onClick={handleSwitchToFincaLite}
                        className="w-full flex items-center gap-3 px-3 py-2 text-sm text-primary hover:bg-gray-50 transition-colors"
                      >
                        <Building2 className="w-4 h-4" /> Switch to FINCALite
                      </button>
                    )}
                    
                    {!isESaveMode && canAccessESave && (
                      <button
                        onClick={() => { setIsESaveModalOpen(true); setIsAvatarMenuOpen(false); }}
                        className="w-full flex items-center gap-3 px-3 py-2 text-sm text-primary hover:bg-gray-50 transition-colors"
                      >
                        <Building2 className="w-4 h-4" /> Switch to E-Save
                      </button>
                    )}
                    
                    <button
                      onClick={handleSignOut}
                      className="w-full flex items-center gap-3 px-3 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <LogOut className="w-4 h-4" /> Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 overflow-y-auto w-full">
          {children}
        </main>
      </div>
    </div>

    {/* Global Modals */}
    <SessionGuard />
    <HistoryModal isOpen={isHistoryOpen} onClose={() => setIsHistoryOpen(false)} />
    <FilingsModal isOpen={isFilingsOpen} onClose={() => setIsFilingsOpen(false)} />
    <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    <AuditTrailModal isOpen={isAuditOpen} onClose={() => setIsAuditOpen(false)} />
    <BugsAndFixesModal isOpen={isBugsAndFixesOpen} onClose={() => setIsBugsAndFixesOpen(false)} />
    <SwapDelegateModal 
      open={isSwapDelegateOpen} 
      onOpenChange={setIsSwapDelegateOpen} 
      originalUserId={activeRole?.id || session?.user?.id}
      originalUserName={activeRole?.user_name || session?.user?.name || ""}
    />
    <CrmModal isOpen={isCrmOpen} onClose={() => setIsCrmOpen(false)} />
    <ESaveLoginModal isOpen={isESaveModalOpen} onClose={() => setIsESaveModalOpen(false)} />
    </>
  );
}
