import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { BulkReportHost } from "@/components/admin/bulk-report/BulkReportHost";
import {
  Link,
  NavLink,
  Navigate,
  useNavigate,
  useLocation,
} from "react-router-dom";
import {
  LayoutDashboard,
  Gauge,
  Receipt,
  Users,
  BookUser,
  Workflow,
  FileCheck2,
  MessageSquare,
  Mailbox,
  LifeBuoy,
  PlayCircle,
  BarChart3,
  Settings,
  LogOut,
  MoreHorizontal,
  X,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Zap,
  UserCog,
  CreditCard,
  Layers,
  Lock,
  ClipboardList,
  CheckSquare,
  CalendarDays,
  Repeat,
  Handshake,
  Banknote,
  Megaphone,
  Gift,
} from "lucide-react";
import AdminThemeToggle from "@/components/AdminThemeToggle";
import AdminNotificationBell from "@/components/admin/AdminNotificationBell";
import AdminAskDrawer, {
  AdminAskFab,
} from "@/components/admin/AdminAskDrawer";
import GlobalVoiceManager from "@/components/GlobalVoiceManager";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { adminLogout, fetchAdminMe } from "@/store/slices/adminAuthSlice";
import { fetchSectionLocks } from "@/store/slices/adminSlice";
import { fetchWorkBadge } from "@/store/slices/workTasksSlice";
import { fetchBillingAccess } from "@/store/slices/billingSlice";
import { fetchProductivityAccess } from "@/store/slices/productivitySlice";
import {
  fetchAdminInbox,
  fetchNotificationPrefs,
} from "@/store/slices/adminNotificationsSlice";
import { fetchConversationsNavBadge } from "@/store/slices/conversationsSlice";
import { getSharedAblyClient } from "@/lib/ably-client";
import {
  installNotificationSoundUnlock,
  isNotificationSoundMuted,
  playNotificationChime,
} from "@/lib/notification-sound";
import {
  shouldPlayAdminNotifyChime,
  shouldPlayInboundSmsChime,
} from "@/lib/inboundSmsNotification";
import type { RealtimeChannel } from "ably";
import { OutOfOfficeBanner } from "@/components/admin/out-of-office/OutOfOfficeBanner";
import { useTranslation } from "react-i18next";
import { logger } from "@/utils/logger";

interface Props {
  children: ReactNode;
}

const NAV_GROUPS = [
  {
    labelKey: "adminNav.groups.overview",
    items: [
      {
        to: "/admin",
        end: true,
        labelKey: "adminNav.dashboard",
        icon: LayoutDashboard,
        sectionKey: "dashboard",
      },
      {
        to: "/admin/contacts",
        labelKey: "adminNav.contacts",
        icon: BookUser,
        sectionKey: "contacts",
      },
      {
        to: "/admin/clients",
        labelKey: "adminNav.clients",
        icon: Users,
        sectionKey: "clients",
      },
      {
        to: "/admin/pipeline",
        labelKey: "adminNav.pipeline",
        icon: Workflow,
        sectionKey: "pipeline",
      },
      {
        to: "/admin/conversations",
        labelKey: "adminNav.conversations",
        icon: MessageSquare,
        sectionKey: "conversations",
      },
      {
        to: "/admin/funding",
        labelKey: "adminNav.funding",
        icon: Banknote,
        sectionKey: "funding",
        affiliateManagersOnly: true,
      },
      {
        to: "/admin/affiliates",
        labelKey: "adminNav.affiliates",
        icon: Handshake,
        sectionKey: "affiliates",
        affiliateManagersOnly: true,
      },
    ],
  },
  {
    labelKey: "adminNav.groups.work",
    items: [
      {
        to: "/admin/documents",
        labelKey: "adminNav.docReview",
        icon: FileCheck2,
        sectionKey: "documents",
      },
      {
        to: "/admin/payments",
        labelKey: "adminNav.payments",
        icon: CreditCard,
        sectionKey: "payments",
      },
      {
        to: "/admin/tradelines",
        labelKey: "adminNav.tradelines",
        icon: Layers,
        sectionKey: "tradelines",
      },
      {
        to: "/admin/subscriptions",
        labelKey: "adminNav.subscriptions",
        icon: Repeat,
        sectionKey: "subscriptions",
      },
      {
        to: "/admin/calendar",
        labelKey: "adminNav.calendar",
        icon: CalendarDays,
        sectionKey: "calendar",
      },
      {
        to: "/admin/my-tasks",
        labelKey: "adminNav.myTasks",
        icon: CheckSquare,
        sectionKey: "my_tasks",
      },
      {
        to: "/admin/productivity",
        labelKey: "adminNav.productivity",
        icon: Gauge,
        productivityOnly: true,
        sectionKey: "productivity",
      },
      {
        to: "/admin/tasks",
        labelKey: "adminNav.clientTasks",
        icon: ClipboardList,
        sectionKey: "tasks",
      },
      {
        to: "/admin/tickets",
        labelKey: "adminNav.support",
        icon: LifeBuoy,
        sectionKey: "tickets",
      },
    ],
  },
  {
    labelKey: "adminNav.groups.content",
    items: [
      {
        to: "/admin/templates",
        labelKey: "adminNav.templates",
        icon: Mailbox,
        sectionKey: "templates",
      },
      {
        to: "/admin/videos",
        labelKey: "adminNav.education",
        icon: PlayCircle,
        sectionKey: "videos",
      },
      {
        to: "/admin/reminder-flows",
        labelKey: "adminNav.reminderFlows",
        icon: Zap,
        sectionKey: "reminder-flows",
      },
      {
        to: "/admin/holiday-greetings",
        labelKey: "adminNav.holidayGreetings",
        icon: Gift,
        sectionKey: "holiday-greetings",
      },
      {
        to: "/admin/event-marketing",
        labelKey: "adminNav.eventMarketing",
        icon: Megaphone,
        sectionKey: "event-marketing",
      },
    ],
  },
  {
    labelKey: "adminNav.groups.insights",
    items: [
      {
        to: "/admin/reports",
        labelKey: "adminNav.reports",
        icon: BarChart3,
        superAdminOnly: true,
        sectionKey: "reports",
      },
      {
        to: "/admin/settings",
        labelKey: "adminNav.settings",
        icon: Settings,
        superAdminOnly: true,
        sectionKey: "settings",
      },
      {
        to: "/admin/billing",
        labelKey: "adminNav.billing",
        icon: Receipt,
        superAdminOnly: true,
        billingOnly: true,
        sectionKey: "billing",
      },
      {
        to: "/admin/people",
        labelKey: "adminNav.people",
        icon: UserCog,
        superAdminOnly: true,
        sectionKey: "people",
      },
    ],
  },
];

/** Phones: preferred bottom-tab order (missing / locked sections are skipped). */
const MOBILE_TAB_PATHS = ["/admin", "/admin/pipeline", "/admin/conversations", "/admin/my-tasks"];

/** Sections affiliate-role users may still see in the admin shell (their scoped pipeline/clients view). */
const AFFILIATE_ALLOWED_SECTION_KEYS = new Set(["dashboard", "pipeline", "clients"]);

export default function AdminLayout({ children }: Props) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, token } = useAppSelector((s) => s.adminAuth);
  const { sectionLocks, sectionLocksLoading, sectionLocksInitialized } =
    useAppSelector((s) => s.admin);
  const workBadge = useAppSelector((s) => s.workTasks.badge);
  const canViewBilling = useAppSelector((s) => s.billing.canView);
  const canViewScorecard = useAppSelector((s) => !!s.productivity.access?.canView);
  const conversationsNavBadge = useAppSelector((s) => s.conversations.navBadgeUnread);
  const notificationPrefs = useAppSelector((s) => s.adminNotifications.prefs);
  const inboundSmsChimeRef = useRef(true);
  const notifyChimePrefsRef = useRef(notificationPrefs);
  const isSuperAdmin = user?.role === "super_admin";
  const isAdmin = user?.role === "admin";
  const isAffiliate = user?.role === "affiliate";
  // Outside funding partner: funding board only (API enforces the same).
  const isUnderwriter = user?.role === "underwriter";
  const lockedKeys = useMemo(
    () =>
      new Set(
        sectionLocks.filter((l) => l.is_locked).map((l) => l.section_key),
      ),
    [sectionLocks],
  );
  const conversationsLocked = useMemo(
    () =>
      sectionLocks.some(
        (l) => l.section_key === "conversations" && l.is_locked,
      ),
    [sectionLocks],
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    notifyChimePrefsRef.current = notificationPrefs;
    const syncChimeGate = () => {
      inboundSmsChimeRef.current = shouldPlayInboundSmsChime(
        notificationPrefs,
        isNotificationSoundMuted(),
      );
    };
    syncChimeGate();
    window.addEventListener("ofg:notification-sound-mute", syncChimeGate);
    return () =>
      window.removeEventListener("ofg:notification-sound-mute", syncChimeGate);
  }, [notificationPrefs]);

  useEffect(() => {
    installNotificationSoundUnlock();
  }, []);

  useEffect(() => {
    if (isSuperAdmin) dispatch(fetchBillingAccess());
  }, [dispatch, isSuperAdmin]);

  useEffect(() => {
    if (token) dispatch(fetchProductivityAccess());
  }, [dispatch, token]);

  useEffect(() => {
    // Always refresh /me so flags like conversations_enabled stay current
    // (login payload may omit them; number assignment can change mid-session).
    if (token) dispatch(fetchAdminMe());
  }, [token, dispatch]);

  useEffect(() => {
    if (token) dispatch(fetchSectionLocks());
  }, [token, dispatch]);

  useEffect(() => {
    if (token && user && user.role !== "affiliate" && user.role !== "underwriter") {
      dispatch(fetchWorkBadge());
    }
  }, [token, user, dispatch]);

  // Conversations nav badge (unread SMS in your inbox).
  useEffect(() => {
    if (!token || !user || user.role === "affiliate" || user.role === "underwriter") return;
    if (conversationsLocked) return;
    dispatch(fetchConversationsNavBadge()).catch((e) =>
      logger.warn("conversations badge load failed", e),
    );
  }, [dispatch, token, user?.id, user?.role, conversationsLocked]);

  // Inbox once on shell load (no polling). Bell refreshes when opened + on Ably push.
  useEffect(() => {
    if (!token || !user || user.role === "affiliate") return;
    dispatch(fetchNotificationPrefs()).catch((e) =>
      logger.warn("notification prefs load failed", e),
    );
    dispatch(fetchAdminInbox()).catch((e) =>
      logger.warn("inbox load failed", e),
    );
  }, [dispatch, token, user?.id, user?.role]);

  // Real-time bell updates (inbound SMS + other in-app alerts) — real-state pattern.
  useEffect(() => {
    if (!token || !user?.id || user.role === "affiliate") return;

    let cancelled = false;
    let channel: RealtimeChannel | null = null;

    const onNew = (msg: { data?: { event_key?: string } }) => {
      const eventKey = msg?.data?.event_key;
      dispatch(fetchAdminInbox()).catch((e) =>
        logger.warn("inbox refresh failed", e),
      );
      if (
        eventKey === "inbound_sms" ||
        eventKey === "missed_call" ||
        eventKey === "voicemail" ||
        eventKey === "call_transcript"
      ) {
        dispatch(fetchConversationsNavBadge()).catch((e) =>
          logger.warn("conversations badge refresh failed", e),
        );
      }
      // SMS chime stays on conversations channel; bell chime for voice events only
      if (
        (eventKey === "missed_call" ||
          eventKey === "voicemail" ||
          eventKey === "call_transcript") &&
        shouldPlayAdminNotifyChime(
          eventKey,
          notifyChimePrefsRef.current,
          isNotificationSoundMuted(),
        )
      ) {
        playNotificationChime();
      }
    };

    void (async () => {
      const client = await getSharedAblyClient(token);
      if (cancelled || !client) return;
      channel = client.channels.get(`admin:${user.id}:notifications`);
      channel.subscribe("new", onNew);
    })();

    return () => {
      cancelled = true;
      try {
        channel?.unsubscribe("new", onNew);
      } catch {
        /* noop */
      }
    };
  }, [dispatch, token, user?.id, user?.role]);

  // Conversations SMS realtime — nav badge + chime (shared Ably client).
  useEffect(() => {
    if (!token || !user?.id || user.role === "affiliate" || user.role === "underwriter") return;
    if (conversationsLocked) return;

    let cancelled = false;
    let channel: RealtimeChannel | null = null;

    const onInboundSms = () => {
      if (inboundSmsChimeRef.current) {
        playNotificationChime();
      }
      dispatch(fetchConversationsNavBadge()).catch((e) =>
        logger.warn("conversations badge refresh failed", e),
      );
    };

    void (async () => {
      const client = await getSharedAblyClient(token);
      if (cancelled || !client) return;
      channel = client.channels.get(`admin:${user.id}:conversations`);
      channel.subscribe("inbound", onInboundSms);
      channel.subscribe("inbound_unknown", onInboundSms);
    })();

    return () => {
      cancelled = true;
      try {
        channel?.unsubscribe("inbound", onInboundSms);
        channel?.unsubscribe("inbound_unknown", onInboundSms);
      } catch {
        /* noop */
      }
    };
  }, [dispatch, token, user?.id, user?.role, conversationsLocked]);

  useEffect(() => {
    if (!token) navigate("/admin/login", { replace: true });
  }, [token, navigate]);

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen]);

  // Phones: the menu sheet closes whenever the route changes.
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Synchronously check if the current route is locked (no flash).
  // Use exact match for items with `end: true` (e.g. /admin dashboard) so the
  // "/admin" prefix doesn't incorrectly match every admin sub-route.
  // affiliate-portal lives outside NAV_GROUPS for managers, so check path too.
  const isAffiliatePortalRoute =
    location.pathname === "/admin/affiliate" ||
    location.pathname.startsWith("/admin/affiliate/");
  const isCurrentLocked =
    !sectionLocksLoading &&
    (NAV_GROUPS.flatMap((g) => g.items).some(
      (item) =>
        item.sectionKey &&
        lockedKeys.has(item.sectionKey) &&
        (item.end
          ? location.pathname === item.to
          : location.pathname.startsWith(item.to)),
    ) ||
      (isAffiliatePortalRoute && lockedKeys.has("affiliate-portal")));

  if (isCurrentLocked) return <Navigate to="/admin" replace />;
  if (isUnderwriter && !location.pathname.startsWith("/admin/funding")) {
    return <Navigate to="/admin/funding" replace />;
  }

  const handleLogout = async () => {
    await dispatch(adminLogout());
    navigate("/admin/login");
  };

  const initials =
    `${user?.first_name?.[0] ?? ""}${user?.last_name?.[0] ?? ""}`.toUpperCase() ||
    "A";
  const fullName = `${user?.first_name ?? ""} ${user?.last_name ?? ""}`.trim();

  // Affiliate role gets a stripped-down shell: their scoped Pipeline/Clients
  // view plus a dedicated "My Affiliate" portal in place of everything else.
  const navGroups = isUnderwriter
    ? [
        {
          labelKey: "adminNav.groups.overview",
          items: NAV_GROUPS.flatMap((g) => g.items).filter((item) => item.to === "/admin/funding"),
        },
      ]
    : isAffiliate
    ? [
        {
          labelKey: "adminNav.groups.overview",
          items: [
            ...NAV_GROUPS.flatMap((g) => g.items).filter((item) =>
              AFFILIATE_ALLOWED_SECTION_KEYS.has(item.sectionKey),
            ),
            {
              to: "/admin/affiliate",
              labelKey: "adminNav.myAffiliate",
              icon: Handshake,
              sectionKey: "affiliate-portal",
            },
          ],
        },
      ]
    : NAV_GROUPS;

  // Phones: up to 4 primary tabs (preferred order, then nav order) from what this role can open.
  const usableNav = navGroups
    .flatMap((g) => g.items)
    .filter((item) => {
      if ((item as any).superAdminOnly && !isSuperAdmin) return false;
      if ((item as any).billingOnly && !canViewBilling) return false;
      if ((item as any).productivityOnly && !canViewScorecard) return false;
      if ((item as any).affiliateManagersOnly && !isSuperAdmin && !isAdmin && !(isUnderwriter && item.to === "/admin/funding")) return false;
      if (item.sectionKey && lockedKeys.has(item.sectionKey)) return false;
      if (item.sectionKey === "conversations" && user != null && !user.conversations_enabled) return false;
      return true;
    });
  const mobileTabs = [
    ...MOBILE_TAB_PATHS.map((to) => usableNav.find((i) => i.to === to)).filter((i): i is (typeof usableNav)[number] => Boolean(i)),
    ...usableNav.filter((i) => !MOBILE_TAB_PATHS.includes(i.to)),
  ].slice(0, 4);

  return (
    <div className="h-[100dvh] overflow-hidden flex bg-background w-full max-w-[100vw]">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-30 bg-black/60 backdrop-blur-sm animate-in fade-in"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      )}

      {/* ── Sidebar ─────────────────────────────────────────── */}
      <aside
        id="admin-nav-sheet"
        aria-label={t("adminNav.menu")}
        className={[
          // Phones: bottom sheet above the tab bar. md+: classic left sidebar.
          "fixed inset-x-0 bottom-0 z-40 h-[85dvh] w-full rounded-t-2xl shadow-2xl",
          "md:relative md:inset-auto md:z-30 md:h-full md:rounded-none md:shadow-none",
          "flex flex-col shrink-0",
          "bg-[#0b0f1a] border-t md:border-t-0 md:border-r border-white/[0.07]",
          "transition-[width,transform] duration-300 ease-in-out overflow-hidden",
          mobileOpen ? "translate-y-0" : "translate-y-full md:translate-y-0",
          collapsed ? "md:w-[68px]" : "md:w-[220px]",
        ].join(" ")}
      >
        {/* Phone sheet header: grip + title + close */}
        <div className="md:hidden relative flex items-center justify-between px-4 pt-3 pb-2 border-b border-white/[0.07] shrink-0">
          <span className="absolute left-1/2 top-1.5 -translate-x-1/2 h-1 w-10 rounded-full bg-white/20" aria-hidden />
          <strong className="mt-2 text-sm font-semibold text-white">{t("adminNav.menu")}</strong>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="mt-2 grid place-items-center w-8 h-8 rounded-full text-slate-300 hover:bg-white/[0.08] transition-colors"
            aria-label={t("adminNav.closeMenu")}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {/* Logo + collapse toggle */}
        <div
          className={`hidden md:flex items-center h-[60px] border-b border-white/[0.07] shrink-0 transition-all duration-300 ${
            collapsed ? "justify-center px-0" : "px-4"
          }`}
        >
          <Link
            to="/admin"
            className="flex items-center gap-2.5 min-w-0 group flex-1"
          >
            {!collapsed && (
              <img
                src="https://disruptinglabs.com/data/optimum/assets/images/logos/logo_with_title_white.png"
                alt="Optimum Credit"
                className="h-5 w-auto min-w-0"
              />
            )}
          </Link>
          {/* Collapse toggle — top-right, desktop only */}
          <button
            onClick={() => setCollapsed(!collapsed)}
            title={
              collapsed
                ? t("adminNav.expandSidebar")
                : t("adminNav.collapseSidebar")
            }
            className="hidden md:flex items-center justify-center w-6 h-6 rounded-md text-slate-600 hover:text-slate-200 hover:bg-white/[0.08] transition-colors shrink-0"
          >
            {collapsed ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronLeft className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Nav groups */}
        <nav className="flex-1 px-2 overflow-y-auto overflow-x-hidden py-2 space-y-4">
          {sectionLocksLoading ? (
            // Skeleton nav while locks load — prevents flash of unlocked sections
            <div className="space-y-4">
              {[4, 4, 3, 3].map((count, gi) => (
                <div key={gi}>
                  {!collapsed && (
                    <div className="px-2 mb-1 h-2 w-12 rounded bg-white/[0.05] animate-pulse" />
                  )}
                  <div className="space-y-0.5">
                    {Array.from({ length: count }).map((_, i) => (
                      <div
                        key={i}
                        className={[
                          "flex items-center rounded-lg animate-pulse bg-white/[0.04]",
                          collapsed
                            ? "justify-center px-0 py-2.5 w-full h-9"
                            : "gap-2.5 px-2.5 py-2 h-9",
                        ].join(" ")}
                      >
                        <div className="w-4 h-4 rounded bg-white/[0.06] shrink-0" />
                        {!collapsed && (
                          <div className="h-2.5 rounded bg-white/[0.06] flex-1" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            navGroups.map((group) => {
              const visibleItems = group.items.filter((item) => {
                if ((item as any).superAdminOnly && !isSuperAdmin) return false;
                if ((item as any).billingOnly && !canViewBilling) return false;
                if ((item as any).productivityOnly && !canViewScorecard) return false;
                if (
                  (item as any).affiliateManagersOnly &&
                  !isSuperAdmin &&
                  !isAdmin &&
                  // Underwriters' only menu item is Funding.
                  !(isUnderwriter && item.to === "/admin/funding")
                )
                  return false;
                return true;
              });
              if (visibleItems.length === 0) return null;
              return (
                <div key={t(group.labelKey)}>
                  {!collapsed && (
                    <div className="px-2 mb-1 text-[9px] font-bold uppercase tracking-[0.15em] text-slate-600">
                      {t(group.labelKey)}
                    </div>
                  )}
                  <div className="space-y-0.5">
                    {visibleItems.map((item) => {
                      const numberGated =
                        item.sectionKey === "conversations" &&
                        user != null &&
                        !user.conversations_enabled;
                      const locked =
                        ((item as any).sectionKey
                          ? lockedKeys.has((item as any).sectionKey)
                          : false) || numberGated;

                      if (locked) {
                        const lockData = sectionLocks.find(
                          (l) => l.section_key === item.sectionKey,
                        );
                        const tooltip = numberGated
                          ? t("adminNav.conversationsNumberRequired")
                          : lockData?.lock_reason
                            ? `${t(item.labelKey)}: ${lockData.lock_reason}`
                            : `${t(item.labelKey)} — ${t("adminNav.sectionLocked")}`;
                        return (
                          <div
                            key={item.to}
                            title={tooltip}
                            className={[
                              "flex items-center rounded-lg text-[13px] font-medium cursor-not-allowed select-none",
                              "text-slate-600 border border-transparent",
                              collapsed
                                ? "justify-center px-0 py-2.5 w-full"
                                : "gap-2.5 px-2.5 py-2",
                            ].join(" ")}
                          >
                            <item.icon className="w-4 h-4 shrink-0 text-slate-700" />
                            {!collapsed && (
                              <>
                                <span className="truncate flex-1">
                                  {t(item.labelKey)}
                                </span>
                                <Lock className="w-3 h-3 text-slate-700 shrink-0" />
                              </>
                            )}
                            {collapsed && (
                              <Lock className="absolute top-0.5 right-0.5 w-2.5 h-2.5 text-slate-700" />
                            )}
                          </div>
                        );
                      }

                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={"end" in item ? item.end : undefined}
                          title={collapsed ? t(item.labelKey) : undefined}
                          onClick={() => setMobileOpen(false)}
                          className={({ isActive }) =>
                            [
                              "flex items-center rounded-lg text-[13px] font-medium transition-all duration-150 group relative",
                              collapsed
                                ? "justify-center px-0 py-2.5 w-full"
                                : "gap-2.5 px-2.5 py-2",
                              isActive
                                ? "bg-primary/[0.18] text-white border border-primary/[0.3] shadow-sm shadow-primary/10"
                                : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] border border-transparent",
                            ].join(" ")
                          }
                        >
                          {({ isActive }) => (
                            <>
                              <item.icon
                                className={`w-4 h-4 shrink-0 transition-colors ${
                                  isActive
                                    ? "text-white"
                                    : "text-slate-500 group-hover:text-slate-300"
                                }`}
                              />
                              {!collapsed && (
                                <span className="truncate flex-1">
                                  {t(item.labelKey)}
                                </span>
                              )}
                              {!collapsed &&
                                item.sectionKey === "my_tasks" &&
                                workBadge.mine_open > 0 && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary/30 text-white shrink-0">
                                    {workBadge.mine_open}
                                  </span>
                                )}
                              {!collapsed &&
                                item.sectionKey === "conversations" &&
                                conversationsNavBadge > 0 && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-accent text-accent-foreground shrink-0 min-w-[1.25rem] text-center">
                                    {conversationsNavBadge > 99
                                      ? "99+"
                                      : conversationsNavBadge}
                                  </span>
                                )}
                              {collapsed &&
                                item.sectionKey === "conversations" &&
                                conversationsNavBadge > 0 && (
                                  <span
                                    className="absolute top-0.5 right-0.5 min-w-[14px] h-3.5 px-0.5 rounded-full bg-accent text-accent-foreground text-[9px] font-bold flex items-center justify-center"
                                    aria-hidden
                                  >
                                    {conversationsNavBadge > 9
                                      ? "9+"
                                      : conversationsNavBadge}
                                  </span>
                                )}
                              {isActive && collapsed && (
                                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-primary rounded-r-full" />
                              )}
                            </>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </nav>

        {/* Footer: user + logout merged */}
        <div className="p-2 border-t border-white/[0.07] shrink-0">
          {!collapsed ? (
            <div className="rounded-xl bg-white/[0.06] border border-white/[0.10] overflow-hidden">
              {/* User info */}
              <div className="flex items-center gap-2.5 px-3 py-2.5">
                {isAffiliate ? (
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-primary-600 border border-primary/50 flex items-center justify-center text-[11px] font-bold text-white shrink-0 shadow-md shadow-primary/30">
                    {initials}
                  </div>
                ) : (
                  <Link
                    to="/admin/profile"
                    className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-primary-600 border border-primary/50 flex items-center justify-center text-[11px] font-bold text-white shrink-0 shadow-md shadow-primary/30 hover:opacity-90 transition-opacity"
                    title={t("adminNav.profile")}
                  >
                    {initials}
                  </Link>
                )}
                {isAffiliate ? (
                  <div className="min-w-0 flex-1">
                    <div className="text-[12px] font-semibold text-white truncate leading-tight">
                      {fullName || "Admin"}
                    </div>
                    <div className="text-[10px] text-slate-400 font-semibold tracking-wide mt-0.5">
                      {t(`adminNav.roles.${user?.role ?? "admin"}`, {
                        defaultValue: user?.role ?? "admin",
                      })}
                    </div>
                  </div>
                ) : (
                  <Link to="/admin/profile" className="min-w-0 flex-1 group">
                    <div className="text-[12px] font-semibold text-white truncate leading-tight group-hover:text-primary transition-colors">
                      {fullName || "Admin"}
                    </div>
                    <div className="text-[10px] text-slate-400 font-semibold tracking-wide mt-0.5">
                      {t(`adminNav.roles.${user?.role ?? "admin"}`, {
                        defaultValue: user?.role ?? "admin",
                      })}
                    </div>
                  </Link>
                )}
                {!isAffiliate && <AdminNotificationBell />}
              </div>
              {/* Divider */}
              <div className="h-px bg-white/[0.07] mx-3" />
              <AdminThemeToggle />
              {/* Logout */}
              <button
                onClick={handleLogout}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-[12px] font-medium text-slate-400 hover:text-red-400 hover:bg-red-400/[0.08] transition-colors"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                {t("adminNav.signOut")}
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5 w-full">
              {isAffiliate ? (
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-primary-600 border border-primary/50 flex items-center justify-center text-[11px] font-bold text-white shadow-md shadow-primary/30">
                  {initials}
                </div>
              ) : (
                <Link
                  to="/admin/profile"
                  title={`${fullName} — ${t("adminNav.profile")}`}
                  className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-primary-600 border border-primary/50 flex items-center justify-center text-[11px] font-bold text-white shadow-md shadow-primary/30 hover:opacity-80 transition-opacity"
                >
                  {initials}
                </Link>
              )}
              {!isAffiliate && <AdminNotificationBell compact />}
              <AdminThemeToggle collapsed />
              <button
                onClick={handleLogout}
                title={t("adminNav.signOut")}
                className="flex items-center justify-center w-full rounded-lg py-1.5 text-slate-500 hover:text-red-400 hover:bg-red-400/[0.08] transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* ── Main area ───────────────────────────────────────── */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Phone top bar */}
        <header className="md:hidden shrink-0 z-20 flex items-center justify-between gap-3 bg-[#0b0f1a] border-b border-white/[0.07] px-4 h-14 pt-[env(safe-area-inset-top)]">
          <Link to="/admin" className="flex items-center gap-2 min-w-0">
            <img
              src="https://disruptinglabs.com/data/optimum/assets/images/logos/logo_with_title_white.png"
              alt="Optimum Credit"
              className="h-5 w-auto"
            />
            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 truncate">{t("adminNav.kicker")}</span>
          </Link>
          <div className="flex items-center gap-1">
            {!isAffiliate && <AdminNotificationBell compact />}
            <AdminThemeToggle compact className="!w-auto" />
          </div>
        </header>

        <main className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden overscroll-y-contain">
          {!sectionLocksInitialized ? (
            <div className="flex items-center justify-center h-full">
              <div className="w-6 h-6 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
            </div>
          ) : (
            <div className="app-page px-4 sm:px-6 lg:px-10 pt-5 sm:pt-6 md:py-8 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8">
              <OutOfOfficeBanner />
              {children}
            </div>
          )}
        </main>
      </div>
      {/* Phone bottom tab bar: 4 primary sections + More (opens the menu sheet) */}
      <nav
        className="md:hidden fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 bg-[#0b0f1a]/95 backdrop-blur border-t border-white/[0.07] pb-[env(safe-area-inset-bottom)]"
        aria-label={t("adminNav.quickNav")}
        data-testid="admin-tabbar"
      >
        {mobileTabs.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={"end" in item ? item.end : undefined}
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold transition-colors ${
                isActive && !mobileOpen ? "text-white" : "text-slate-500"
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && !mobileOpen && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-primary" aria-hidden />}
                <span className="relative">
                  <item.icon className="w-5 h-5" />
                  {item.sectionKey === "conversations" && conversationsNavBadge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[1rem] h-4 px-1 rounded-full bg-accent text-accent-foreground text-[9px] font-bold grid place-items-center">
                      {conversationsNavBadge > 99 ? "99+" : conversationsNavBadge}
                    </span>
                  )}
                  {item.sectionKey === "my_tasks" && workBadge.mine_open > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[1rem] h-4 px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-bold grid place-items-center">
                      {workBadge.mine_open > 99 ? "99+" : workBadge.mine_open}
                    </span>
                  )}
                </span>
                <span className="truncate max-w-full px-1">{t(item.labelKey)}</span>
              </>
            )}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => {
            setCollapsed(false);
            setMobileOpen((v) => !v);
          }}
          aria-expanded={mobileOpen}
          aria-controls="admin-nav-sheet"
          className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold transition-colors ${
            mobileOpen ? "text-white" : "text-slate-500"
          }`}
          data-testid="admin-tabbar-more"
        >
          {mobileOpen && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-primary" aria-hidden />}
          <MoreHorizontal className="w-5 h-5" />
          <span>{t("adminNav.more")}</span>
        </button>
      </nav>
      <AdminAskFab />
      <AdminAskDrawer />
      {/* Bulk report upload: window + background work + floating pill on every page. */}
      <BulkReportHost sidebarWidth={collapsed ? 68 : 220} />
      {user?.conversations_enabled && <GlobalVoiceManager />}
    </div>
  );
}
