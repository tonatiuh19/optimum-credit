/**
 * Start a group text: pick 2–9 people (clients, contacts or typed numbers) as chips,
 * the OFG line, confirm they know each other, write the first message.
 * Used by Conversations → New message (Group mode) and Group texts → New group.
 */
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useFormik } from "formik";
import * as Yup from "yup";
import { AlertTriangle, Loader2, Send, Settings, ShieldCheck, User, Users, X } from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { checkGroupMembers, clearGroupTextErrors, createGroupText, fetchGroupTexts } from "@/store/slices/groupTextsSlice";
import {
  ConversationComposeTargetPicker,
  type ConversationComposeTarget,
} from "@/components/admin/ConversationComposeTargetPicker";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import {
  addGroupMemberChip,
  formatUsPhone,
  GROUP_TEXT_MAX_PEOPLE,
  toGroupE164,
  type GroupMemberChip,
} from "@/lib/groupTexting";
import type { GroupMemberCheck } from "@shared/api";

type ChipFlag = "opted_out" | "invalid" | "own_line" | null;

/** Turns a picked search result into a chip (null when the person has no phone). */
export function groupChipFromTarget(target: ConversationComposeTarget): GroupMemberChip | { noPhone: string } {
  if (target.kind === "phone") {
    return { phone: toGroupE164(target.phone) ?? target.phone, label: target.label || formatUsPhone(target.phone), kind: "phone" };
  }
  const person = target.kind === "client" ? target.client : target.contact;
  const name = `${person.first_name || ""} ${person.last_name || ""}`.trim();
  const raw = String(person.phone || "").trim();
  if (!raw) return { noPhone: name };
  return { phone: toGroupE164(raw) ?? raw, label: name || formatUsPhone(raw), kind: target.kind };
}

function chipFlag(chip: GroupMemberChip, checks: Record<string, GroupMemberCheck>): ChipFlag {
  if (!toGroupE164(chip.phone)) return "invalid";
  const c = checks[chip.phone];
  if (c?.own_line) return "own_line";
  if (c?.opted_out) return "opted_out";
  return null;
}

const FLAG_KEY: Record<Exclude<ChipFlag, null>, string> = {
  opted_out: "groupTexts.compose.chipOptedOut",
  invalid: "groupTexts.compose.chipInvalid",
  own_line: "groupTexts.compose.chipOwnLine",
};

interface Props {
  initialMembers?: GroupMemberChip[];
  initialBody?: string;
  /** Called with the new group id after it was created. */
  onCreated: (groupId: number) => void;
  onCancel: () => void;
  /** Super admins: open the Lines dialog (shown when no line can send groups). */
  onManageLines?: () => void;
  className?: string;
}

export function GroupTextComposeForm({ initialMembers, initialBody, onCreated, onCancel, onManageLines, className }: Props) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { lines, linesLoaded, creating, createError, memberChecks } = useAppSelector((s) => s.groupTexts);
  const isSuper = useAppSelector((s) => s.adminAuth.user?.role) === "super_admin";

  useEffect(() => {
    if (!linesLoaded) void dispatch(fetchGroupTexts());
    dispatch(clearGroupTextErrors());
  }, [dispatch, linesLoaded]);

  const schema = useMemo(
    () =>
      Yup.object({
        ofg_number_id: Yup.number().min(1, t("groupTexts.form.lineRequired")).required(t("groupTexts.form.lineRequired")),
        members: Yup.array()
          .min(2, t("groupTexts.form.phonesCount", { max: GROUP_TEXT_MAX_PEOPLE }))
          .max(GROUP_TEXT_MAX_PEOPLE, t("groupTexts.form.phonesCount", { max: GROUP_TEXT_MAX_PEOPLE })),
        name: Yup.string().max(200),
        body: Yup.string().trim().required(t("groupTexts.form.bodyRequired")).max(1600),
        members_know_each_other: Yup.boolean().oneOf([true], t("groupTexts.form.knowRequired")),
      }),
    [t],
  );

  const formik = useFormik({
    initialValues: {
      ofg_number_id: lines[0]?.id ?? 0,
      members: initialMembers ?? ([] as GroupMemberChip[]),
      name: "",
      body: initialBody ?? "",
      members_know_each_other: false,
    },
    validationSchema: schema,
    onSubmit: async (v) => {
      if (v.members.some((m) => chipFlag(m, memberChecks))) return;
      const r = await dispatch(
        createGroupText({
          ofg_number_id: Number(v.ofg_number_id),
          phones: v.members.map((m) => m.phone),
          name: v.name.trim() || null,
          body: v.body.trim(),
          members_know_each_other: v.members_know_each_other,
        }),
      );
      if (createGroupText.fulfilled.match(r)) {
        void dispatch(fetchGroupTexts());
        onCreated(r.payload.group.id);
      }
    },
  });

  // Lines arrive after mount: default to the first usable line (keeps whatever was typed).
  const firstLineId = lines[0]?.id ?? 0;
  const pickedLine = formik.values.ofg_number_id;
  const setField = formik.setFieldValue;
  useEffect(() => {
    if (firstLineId && !lines.some((l) => l.id === Number(pickedLine))) void setField("ofg_number_id", firstLineId, false);
  }, [firstLineId, lines, pickedLine, setField]);

  // Check new people for STOP / our own lines as they're added.
  const members = formik.values.members;
  useEffect(() => {
    const unchecked = members.map((m) => m.phone).filter((p) => toGroupE164(p) && !memberChecks[p]);
    if (unchecked.length) void dispatch(checkGroupMembers(unchecked));
  }, [dispatch, members, memberChecks]);

  const flagged = members.some((m) => chipFlag(m, memberChecks));
  const err = (k: "ofg_number_id" | "members" | "body") =>
    (formik.touched[k] || formik.submitCount > 0) && formik.errors[k] ? String(formik.errors[k]) : null;

  if (linesLoaded && !lines.length) {
    return (
      <div className={cn("rounded-xl border border-border bg-muted/40 p-4 space-y-2 animate-in fade-in-0 duration-200", className)}>
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Users className="w-4 h-4 text-muted-foreground" />
          {t("groupTexts.compose.lineOffTitle")}
        </div>
        <p className="text-xs text-muted-foreground">{t("groupTexts.compose.lineOffBody")}</p>
        {isSuper && onManageLines && (
          <Button size="sm" variant="outline" className="gap-1.5" onClick={onManageLines}>
            <Settings className="w-4 h-4" />
            {t("groupTexts.compose.manageLines")}
          </Button>
        )}
      </div>
    );
  }

  const addTarget = (target: ConversationComposeTarget | null) => {
    if (!target) return;
    const chip = groupChipFromTarget(target);
    if ("noPhone" in chip) {
      formik.setFieldError("members", t("groupTexts.compose.chipNoPhone", { name: chip.noPhone }));
      return;
    }
    void formik.setFieldValue("members", addGroupMemberChip(members, chip));
    void formik.setFieldTouched("members", true, false);
  };

  return (
    <form onSubmit={formik.handleSubmit} className={cn("space-y-3 animate-in fade-in-0 duration-200", className)}>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-medium text-foreground">
          <span>{t("groupTexts.compose.addPeople")}</span>
          <span className={cn("text-muted-foreground", members.length > GROUP_TEXT_MAX_PEOPLE && "text-destructive")}>
            {t("groupTexts.compose.peopleCount", { n: members.length, max: GROUP_TEXT_MAX_PEOPLE })}
          </span>
        </div>
        {members.length < GROUP_TEXT_MAX_PEOPLE && (
          <ConversationComposeTargetPicker value={null} onChange={addTarget} disabled={creating} />
        )}
        {members.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label={t("groupTexts.form.phones")}>
            {members.map((m) => {
              const flag = chipFlag(m, memberChecks);
              return (
                <li
                  key={m.phone}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border pl-2 pr-1 py-1 text-xs animate-in zoom-in-95 duration-150",
                    flag ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-border bg-card text-foreground",
                  )}
                >
                  {flag ? <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> : <User className="w-3.5 h-3.5 shrink-0 text-primary" />}
                  <span className="max-w-[10rem] truncate font-medium">{m.label}</span>
                  {m.kind !== "phone" && <span className="text-muted-foreground">{formatUsPhone(m.phone)}</span>}
                  {flag && <span className="font-medium">· {t(FLAG_KEY[flag])}</span>}
                  <button
                    type="button"
                    onClick={() => void formik.setFieldValue("members", members.filter((x) => x.phone !== m.phone))}
                    className="rounded-full p-0.5 hover:bg-muted"
                    aria-label={t("groupTexts.compose.chipRemove", { name: m.label })}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-[11px] text-muted-foreground">{t("groupTexts.compose.addPeopleHint")}</p>
        {flagged && <p className="text-xs text-destructive">{t("groupTexts.compose.blockedPeople")}</p>}
        {err("members") && <p className="text-xs text-destructive">{err("members")}</p>}
      </div>

      {lines.length > 1 && (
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
      )}
      {lines.length === 1 && (
        <p className="text-xs text-muted-foreground">
          {t("groupTexts.form.line")}: <span className="font-medium text-foreground">{formatUsPhone(lines[0].e164)}</span>
        </p>
      )}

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
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("groupTexts.cancel")}
        </Button>
        <Button type="submit" disabled={creating || flagged || !linesLoaded} className="gap-1.5">
          {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {t("groupTexts.form.submit")}
        </Button>
      </div>
    </form>
  );
}
