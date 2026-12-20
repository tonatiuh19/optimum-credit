import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormik } from "formik";
import * as Yup from "yup";
import {
  ArrowLeft,
  Loader2,
  Phone,
  Plus,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  addGroupMember,
  clearGroupTextErrors,
  closeGroupText,
  createGroupText,
  fetchGroupText,
  fetchGroupTextingLines,
  fetchGroupTexts,
  removeGroupMember,
  sendGroupText,
  setGroupTextingLine,
  setGroupTextsSearch,
  setGroupTextsStatusFilter,
  updateGroupText,
} from "@/store/slices/groupTextsSlice";
import type { GroupTextMember, GroupTextSummary } from "@shared/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatUsPhone, groupPhonesFromText, isUsMobileForGroup, GROUP_TEXT_MAX_PEOPLE } from "@/lib/groupTexting";

const POLL_MS = 15_000;

function memberLabel(m: GroupTextMember): string {
  return m.display_name?.trim() || formatUsPhone(m.phone_e164);
}

function timeLabel(iso: string | null, lang: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return d.toLocaleString(lang, sameDay ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" });
}

/** Group texts (group MMS on staff OFG lines). Rendered inside Admin → Conversations. */
export function GroupTextsHub({ initialGroupId, onExit }: { initialGroupId?: number | null; onExit: () => void }) {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const role = useAppSelector((s) => s.adminAuth.user?.role);
  const st = useAppSelector((s) => s.groupTexts);
  const [newOpen, setNewOpen] = useState(false);
  const [linesOpen, setLinesOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const isSuper = role === "super_admin";

  useEffect(() => {
    void dispatch(fetchGroupTexts());
  }, [dispatch, st.statusFilter]);

  useEffect(() => {
    const h = window.setTimeout(() => void dispatch(fetchGroupTexts()), 300);
    return () => window.clearTimeout(h);
  }, [dispatch, st.search]);

  useEffect(() => {
    if (initialGroupId) void dispatch(fetchGroupText({ id: initialGroupId }));
  }, [dispatch, initialGroupId]);

  // Light polling while the hub is open (new replies from phones).
  const activeId = st.activeId;
  useEffect(() => {
    const h = window.setInterval(() => {
      if (document.hidden) return;
      void dispatch(fetchGroupTexts());
      if (activeId) void dispatch(fetchGroupText({ id: activeId, silent: true }));
    }, POLL_MS);
    return () => window.clearInterval(h);
  }, [dispatch, activeId]);

  return (
    <div className="flex flex-col gap-3 flex-1 min-h-0">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" onClick={onExit} className="gap-1.5">
          <ArrowLeft className="w-4 h-4" />
          {t("groupTexts.backToInbox")}
        </Button>
        <div className="flex items-center gap-2 mr-auto">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Users className="w-4 h-4" />
          </span>
          <h2 className="text-base font-semibold text-foreground">{t("groupTexts.title")}</h2>
        </div>
        {isSuper && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={() => {
              setLinesOpen(true);
              void dispatch(fetchGroupTextingLines());
            }}
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">{t("groupTexts.lines.button")}</span>
          </Button>
        )}
        <Button size="sm" className="gap-1.5" disabled={!st.lines.length} onClick={() => setNewOpen(true)} title={!st.lines.length ? t("groupTexts.noLinesHint") : undefined}>
          <Plus className="w-4 h-4" />
          {t("groupTexts.new")}
        </Button>
      </div>

      {!st.listLoading && !st.lines.length && (
        <div className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          {t("groupTexts.noLinesHint")}
        </div>
      )}

      <div className="grid lg:grid-cols-[320px_minmax(0,1fr)] gap-4 flex-1 min-h-0 lg:min-h-[28rem]">
        {renderGroupList(st.groups, st.activeId, i18n.language)}
        <GroupThread lang={i18n.language} onMembers={() => setMembersOpen(true)} />
      </div>

      <NewGroupDialog open={newOpen} onOpenChange={setNewOpen} />
      {isSuper && <LinesDialog open={linesOpen} onOpenChange={setLinesOpen} />}
      <MembersDialog open={membersOpen} onOpenChange={setMembersOpen} />
    </div>
  );

  function renderGroupList(groups: GroupTextSummary[], sel: number | null, lang: string) {
    return (
      <div className={cn("bg-card rounded-2xl border border-border flex flex-col overflow-hidden min-h-[60vh] lg:min-h-0", sel ? "hidden lg:flex" : "flex")}>
        <div className="p-3 border-b border-border space-y-2 shrink-0">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              value={st.search}
              onChange={(e) => dispatch(setGroupTextsSearch(e.target.value))}
              placeholder={t("groupTexts.search")}
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-input bg-background text-sm"
            />
          </div>
          <div className="flex gap-1 rounded-xl bg-muted p-1">
            {(["open", "closed"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => dispatch(setGroupTextsStatusFilter(k))}
                className={cn(
                  "flex-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors",
                  st.statusFilter === k ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(`groupTexts.status.${k}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {st.listLoading && !groups.length ? (
            <div className="flex justify-center p-6">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : st.listError ? (
            <p className="p-4 text-xs text-destructive">{st.listError}</p>
          ) : !groups.length ? (
            <div className="p-6 text-center">
              <Users className="w-8 h-8 mx-auto text-muted-foreground/50 mb-2" />
              <p className="text-xs text-muted-foreground">{t("groupTexts.empty")}</p>
            </div>
          ) : (
            groups.map((g) => {
              const active = g.members.filter((m) => !m.removed);
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => dispatch(fetchGroupText({ id: g.id }))}
                  className={cn(
                    "w-full text-left px-3 py-3 border-b border-border/60 transition-colors hover:bg-muted/50 animate-in fade-in-0",
                    sel === g.id && "bg-primary/5",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-semibold">
                      <Users className="w-4 h-4" />
                      <span className="absolute -bottom-1 -right-1 rounded-full bg-card border border-border px-1 text-[10px] text-foreground">{active.length + 1}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className={cn("truncate text-sm", g.unread_count ? "font-semibold text-foreground" : "font-medium text-foreground")}>{g.name}</span>
                        <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{timeLabel(g.last_message_at, lang)}</span>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{g.last_message_preview || active.map(memberLabel).join(", ")}</p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">{t("groupTexts.badge")}</Badge>
                        {g.origin === "phone" && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground">
                            <Smartphone className="w-3 h-3" />
                            {t("groupTexts.fromPhone")}
                          </span>
                        )}
                        {g.unread_count > 0 && (
                          <span className="ml-auto inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
                            {g.unread_count}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  }
}

function GroupThread({ lang, onMembers }: { lang: string; onMembers: () => void }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { detail, detailLoading, detailError, activeId, sending, sendError, memberSaving } = useAppSelector((s) => s.groupTexts);
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  // Never carry a draft from one group into another (it would text the wrong people).
  useEffect(() => {
    setDraft("");
  }, [activeId]);
  const count = detail?.messages.length ?? 0;
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [count, activeId]);

  if (!activeId) {
    return (
      <div className="hidden lg:flex bg-card rounded-2xl border border-border items-center justify-center p-8 text-center">
        <div>
          <Users className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
          <p className="text-sm text-muted-foreground max-w-xs">{t("groupTexts.pick")}</p>
        </div>
      </div>
    );
  }
  const g = detail?.group;
  const activeMembers = g?.members.filter((m) => !m.removed) ?? [];
  const optedOut = activeMembers.filter((m) => m.opted_out);
  const closed = g?.status === "closed" || g?.status === "archived";
  const lineOff = g ? !g.line_enabled : false;
  const send = async () => {
    const body = draft.trim();
    if (!body || !g) return;
    const r = await dispatch(sendGroupText({ id: g.id, body }));
    if (sendGroupText.fulfilled.match(r)) setDraft("");
  };

  return (
    <div className="bg-card rounded-2xl border border-border flex flex-col overflow-hidden h-[calc(100dvh-22rem)] min-h-[22rem] lg:h-auto lg:min-h-0 animate-in fade-in-0 slide-in-from-right-2 duration-200">
      <div className="flex items-center gap-2 border-b border-border p-3">
        <Button size="icon" variant="ghost" className="lg:hidden h-8 w-8" onClick={() => dispatch(closeGroupText())} aria-label={t("groupTexts.backToList")}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground">{g?.name ?? "…"}</span>
            <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">{t("groupTexts.badge")}</Badge>
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {g ? t("groupTexts.viaLine", { line: formatUsPhone(g.line_e164 || ""), owner: g.line_owner_name || "—" }) : ""}
          </p>
        </div>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={onMembers} disabled={!g} aria-label={t("groupTexts.members.title", { n: activeMembers.length + 1 })}>
          <Users className="w-4 h-4" />
          <span>{activeMembers.length + 1}</span>
        </Button>
        {g && (
          <Button
            size="sm"
            variant="ghost"
            disabled={memberSaving}
            onClick={() => dispatch(updateGroupText({ id: g.id, status: closed ? "open" : "closed" }))}
          >
            {closed ? t("groupTexts.reopen") : t("groupTexts.close")}
          </Button>
        )}
      </div>

      {g?.parent_conversation_id && (
        <button
          type="button"
          onClick={() => dispatch(fetchGroupText({ id: g.parent_conversation_id! }))}
          className="border-b border-border bg-muted/40 px-3 py-1.5 text-left text-xs text-muted-foreground hover:text-foreground"
        >
          {t("groupTexts.continues")}
        </button>
      )}

      <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-background/40">
        {detailLoading && !detail ? (
          <div className="flex justify-center p-6">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : detailError ? (
          <p className="text-xs text-destructive">{detailError}</p>
        ) : (
          detail?.messages.map((m) => {
            if (m.direction === "system" || m.direction === "internal") {
              return (
                <div key={m.id} className="flex justify-center">
                  <span className="rounded-full bg-muted px-3 py-1 text-[11px] text-muted-foreground text-center max-w-[90%]">{m.body}</span>
                </div>
              );
            }
            const out = m.direction === "outbound";
            const who = out
              ? m.sent_by_admin_name || t("groupTexts.you")
              : (() => {
                  const mem = g?.members.find((x) => x.phone_e164 === m.from_address);
                  return mem ? memberLabel(mem) : formatUsPhone(m.from_address || "");
                })();
            return (
              <div key={m.id} className={cn("flex flex-col animate-in fade-in-0 slide-in-from-bottom-1", out ? "items-end" : "items-start")}>
                <span className="mb-0.5 px-1 text-[10px] text-muted-foreground">
                  {who} · {timeLabel(m.created_at, lang)}
                </span>
                <div
                  className={cn(
                    "max-w-[85%] sm:max-w-[70%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words",
                    out ? "bg-primary text-primary-foreground rounded-br-md" : "bg-card border border-border text-foreground rounded-bl-md",
                  )}
                >
                  {m.media_url && (m.media_content_type || "").startsWith("image/") && (
                    <img src={m.media_url} alt="" className="mb-1 max-h-60 rounded-lg object-cover" loading="lazy" />
                  )}
                  {m.media_url && !(m.media_content_type || "").startsWith("image/") && (
                    <a href={m.media_url} target="_blank" rel="noreferrer" className="underline text-xs">
                      {t("groupTexts.attachment")}
                    </a>
                  )}
                  {m.body}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-border p-3 space-y-2">
        {optedOut.length > 0 && (
          <p className="rounded-lg bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
            {t("groupTexts.optedOutBlock", { names: optedOut.map(memberLabel).join(", ") })}
          </p>
        )}
        {sendError && <p className="text-xs text-destructive">{sendError}</p>}
        <div className="flex items-end gap-2">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder={lineOff ? t("groupTexts.lineOffHint") : closed ? t("groupTexts.closedHint") : t("groupTexts.composer", { n: activeMembers.length })}
            maxLength={1600}
            rows={2}
            className="min-h-[44px] resize-none"
            disabled={!g || closed || lineOff}
          />
          <Button onClick={() => void send()} disabled={!draft.trim() || sending || !g || closed || lineOff || optedOut.length > 0} className="h-11 w-11 shrink-0" size="icon" aria-label={t("groupTexts.send")}>
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </Button>
        </div>
        <p className="text-[10px] text-muted-foreground">{t("groupTexts.everyoneSees")}</p>
      </div>
    </div>
  );
}

function NewGroupDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { lines, creating, createError } = useAppSelector((s) => s.groupTexts);
  const schema = useMemo(
    () =>
      Yup.object({
        ofg_number_id: Yup.number().required(t("groupTexts.form.lineRequired")).min(1, t("groupTexts.form.lineRequired")),
        phones: Yup.string()
          .required(t("groupTexts.form.phonesRequired"))
          .test("valid", t("groupTexts.form.phonesInvalid"), (v) => groupPhonesFromText(v || "").every(isUsMobileForGroup))
          .test("count", t("groupTexts.form.phonesCount", { max: GROUP_TEXT_MAX_PEOPLE }), (v) => {
            const n = new Set(groupPhonesFromText(v || "").map((p) => p.replace(/\D/g, "").slice(-10))).size;
            return n >= 2 && n <= GROUP_TEXT_MAX_PEOPLE;
          }),
        name: Yup.string().max(200),
        body: Yup.string().trim().required(t("groupTexts.form.bodyRequired")).max(1600),
        members_know_each_other: Yup.boolean().oneOf([true], t("groupTexts.form.knowRequired")),
      }),
    [t],
  );
  const formik = useFormik({
    initialValues: { ofg_number_id: lines[0]?.id ?? 0, phones: "", name: "", body: "", members_know_each_other: false },
    enableReinitialize: true,
    validationSchema: schema,
    onSubmit: async (v, helpers) => {
      const r = await dispatch(
        createGroupText({
          ofg_number_id: Number(v.ofg_number_id),
          phones: groupPhonesFromText(v.phones),
          name: v.name.trim() || null,
          body: v.body.trim(),
          members_know_each_other: v.members_know_each_other,
        }),
      );
      if (createGroupText.fulfilled.match(r)) {
        helpers.resetForm();
        onOpenChange(false);
        void dispatch(fetchGroupTexts());
      }
    },
  });
  const count = new Set(groupPhonesFromText(formik.values.phones).map((p) => p.replace(/\D/g, "").slice(-10))).size;
  const err = (k: keyof typeof formik.values) => (formik.touched[k] && formik.errors[k] ? String(formik.errors[k]) : null);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) dispatch(clearGroupTextErrors());
        onOpenChange(v);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="w-5 h-5 text-primary" />
            {t("groupTexts.form.title")}
          </DialogTitle>
          <DialogDescription>{t("groupTexts.form.subtitle")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={formik.handleSubmit} className="space-y-3">
          <label className="block text-xs font-medium text-foreground">
            {t("groupTexts.form.line")}
            <select
              name="ofg_number_id"
              value={formik.values.ofg_number_id}
              onChange={formik.handleChange}
              className="mt-1 w-full h-10 rounded-xl border border-input bg-background px-3 text-sm"
            >
              {lines.map((l) => (
                <option key={l.id} value={l.id}>
                  {formatUsPhone(l.e164)} · {l.owner_name || l.friendly_name || ""}
                </option>
              ))}
            </select>
            {err("ofg_number_id") && <span className="text-destructive">{err("ofg_number_id")}</span>}
          </label>
          <label className="block text-xs font-medium text-foreground">
            {t("groupTexts.form.phones")} <span className="text-muted-foreground">({count}/{GROUP_TEXT_MAX_PEOPLE})</span>
            <Textarea
              name="phones"
              value={formik.values.phones}
              onChange={formik.handleChange}
              onBlur={formik.handleBlur}
              placeholder={t("groupTexts.form.phonesPlaceholder")}
              rows={3}
              className="mt-1"
            />
            {err("phones") && <span className="text-destructive">{err("phones")}</span>}
          </label>
          <label className="block text-xs font-medium text-foreground">
            {t("groupTexts.form.name")}
            <input
              name="name"
              value={formik.values.name}
              onChange={formik.handleChange}
              placeholder={t("groupTexts.form.namePlaceholder")}
              className="mt-1 w-full h-10 rounded-xl border border-input bg-background px-3 text-sm"
            />
          </label>
          <label className="block text-xs font-medium text-foreground">
            {t("groupTexts.form.body")}
            <Textarea name="body" value={formik.values.body} onChange={formik.handleChange} onBlur={formik.handleBlur} rows={3} maxLength={1600} className="mt-1" />
            {err("body") && <span className="text-destructive">{err("body")}</span>}
          </label>
          <label className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs text-foreground cursor-pointer">
            <Checkbox
              checked={formik.values.members_know_each_other}
              onCheckedChange={(v) => void formik.setFieldValue("members_know_each_other", v === true)}
              className="mt-0.5"
            />
            <span>
              <span className="flex items-center gap-1 font-medium">
                <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                {t("groupTexts.form.know")}
              </span>
              <span className="text-muted-foreground">{t("groupTexts.form.knowHint")}</span>
              {formik.submitCount > 0 && formik.errors.members_know_each_other && (
                <span className="block text-destructive">{String(formik.errors.members_know_each_other)}</span>
              )}
            </span>
          </label>
          {createError && <p className="text-xs text-destructive">{createError}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("groupTexts.cancel")}
            </Button>
            <Button type="submit" disabled={creating} className="gap-1.5">
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {t("groupTexts.form.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MembersDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { detail, memberSaving, memberError } = useAppSelector((s) => s.groupTexts);
  const [phone, setPhone] = useState("");
  const g = detail?.group;
  if (!g) return null;
  const active = g.members.filter((m) => !m.removed);
  const removed = g.members.filter((m) => m.removed);
  const add = async () => {
    const r = await dispatch(addGroupMember({ id: g.id, phone }));
    if (addGroupMember.fulfilled.match(r)) setPhone("");
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("groupTexts.members.title", { n: active.length + 1 })}</DialogTitle>
          <DialogDescription>{t("groupTexts.members.subtitle")}</DialogDescription>
        </DialogHeader>
        <ul className="space-y-1.5">
          <li className="flex items-center gap-2 rounded-xl bg-primary/5 px-3 py-2 text-sm">
            <Phone className="w-4 h-4 text-primary" />
            <span className="flex-1">{formatUsPhone(g.line_e164 || "")}</span>
            <Badge variant="secondary" className="text-[10px]">{t("groupTexts.members.ourLine")}</Badge>
          </li>
          {active.map((m) => (
            <li key={m.id} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm animate-in fade-in-0">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-foreground">
                  {m.client_id ? (
                    <a href={`/admin/clients/${m.client_id}`} className="hover:underline">
                      {memberLabel(m)}
                    </a>
                  ) : (
                    memberLabel(m)
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  {formatUsPhone(m.phone_e164)}
                  {m.client_id ? ` · ${t("groupTexts.members.client")}` : m.contact_id ? ` · ${t("groupTexts.members.contact")}` : ""}
                </div>
              </div>
              {m.opted_out && <Badge variant="destructive" className="text-[10px]">STOP</Badge>}
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                disabled={memberSaving}
                onClick={() => dispatch(removeGroupMember({ id: g.id, memberId: m.id }))}
                aria-label={t("groupTexts.members.remove")}
              >
                <UserMinus className="w-4 h-4" />
              </Button>
            </li>
          ))}
        </ul>
        {removed.length > 0 && (
          <div className="text-xs text-muted-foreground">
            <div className="font-medium mb-1">{t("groupTexts.members.removed")}</div>
            {removed.map((m) => (
              <div key={m.id} className="flex items-center gap-1">
                <X className="w-3 h-3" />
                {memberLabel(m)} · {t(`groupTexts.members.reason.${m.removed_reason || "sync"}`)}
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={t("groupTexts.members.addPlaceholder")}
            className="flex-1 h-10 rounded-xl border border-input bg-background px-3 text-sm"
          />
          <Button onClick={() => void add()} disabled={!isUsMobileForGroup(phone) || memberSaving || !g.line_enabled || active.length >= GROUP_TEXT_MAX_PEOPLE} className="gap-1.5">
            <UserPlus className="w-4 h-4" />
            {t("groupTexts.members.add")}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">{t("groupTexts.members.changeHint")}</p>
        {memberError && <p className="text-xs text-destructive">{memberError}</p>}
      </DialogContent>
    </Dialog>
  );
}

function LinesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { adminLines, adminLinesLoading, lineSavingId, lineError } = useAppSelector((s) => s.groupTexts);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("groupTexts.lines.title")}</DialogTitle>
          <DialogDescription>{t("groupTexts.lines.subtitle")}</DialogDescription>
        </DialogHeader>
        {adminLinesLoading && !adminLines.length ? (
          <div className="flex justify-center p-4">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <ul className="space-y-2">
            {adminLines.map((l) => (
              <li key={l.id} className="flex items-center gap-3 rounded-xl border border-border px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-foreground">{formatUsPhone(l.e164)}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    {l.owner_name || t("groupTexts.lines.unassigned")}
                    {!l.eligible && l.blocked_reason && !(l.blocked_reason === "not_assigned" && !l.owner_name)
                      ? ` · ${t(`groupTexts.lines.blocked.${l.blocked_reason}`)}`
                      : ""}
                  </div>
                </div>
                {lineSavingId === l.id ? (
                  <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                ) : (
                  <Switch
                    checked={l.enabled}
                    disabled={!l.eligible && !l.enabled}
                    onCheckedChange={(v) => dispatch(setGroupTextingLine({ id: l.id, enabled: v }))}
                    aria-label={formatUsPhone(l.e164)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {lineError && <p className="text-xs text-destructive">{lineError}</p>}
        <p className="text-[11px] text-muted-foreground">{t("groupTexts.lines.note")}</p>
      </DialogContent>
    </Dialog>
  );
}
